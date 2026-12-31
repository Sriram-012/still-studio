function check(ok) {
  if (!ok) throw Object.assign(new Error("Invalid request"), { status: 400 });
}

async function reference(client, file) {
  const match =
    /^data:(image\/(?:png|jpeg|webp)|video\/mp4);base64,([\w+/=]+)$/.exec(file);
  check(match);
  const [, type, data] = match;
  const bytes = Buffer.from(data, "base64");
  check(bytes.length && bytes.length <= 10_000_000);
  const url = await client.storage.upload(
    new File([bytes], "reference." + type.split("/")[1], { type }),
  );
  return type.startsWith("image/")
    ? { type: "input_image", image_url: url }
    : { type: "input_file", file_url: url, mime_type: type };
}

// Keep the wire format small. Only final or directly viewable media reaches the browser.
export function snapshot(r) {
  const media = [];
  for (const item of r.final_artifacts.length
    ? r.final_artifacts
    : r.artifacts) {
    const files =
      item.files?.filter(
        (f) =>
          /^https:\/\//.test(f.url) && /^(image|video)\//.test(f.mime_type),
      ) || [];
    const file =
      files.find((f) => f.role === "original") ||
      files.find((f) => f.mime_type.startsWith(item.media_type + "/")) ||
      files[0];
    if (file) media.push({ url: file.url, type: file.mime_type.split("/")[0] });
  }
  const active = r.output.findLast(
    (i) => i.type === "fal.operation" && i.status === "in_progress",
  );
  return {
    id: r.id,
    status: r.status,
    text: r.output_text,
    media,
    question: r.pending_inputs[0],
    activity: active?.name,
    cost: r.usage?.cost?.settled,
    failure: r.error?.code,
    blocked: !!r.fal.pending_submission,
  };
}

export async function dispatch(client, b) {
  const api = client.agent.responses;
  const options = { timeoutMs: 45000 };
  if (b.id) check(typeof b.id === "string" && b.id.length < 256);
  if (b.action === "read" && b.id)
    return snapshot(await api.retrieve(b.id, options));
  check(typeof b.key === "string" && /^[\da-f-]{36}$/i.test(b.key));
  options.idempotencyKey = b.key;
  if (b.action === "answer" && b.id)
    return snapshot(await api.answer(b.id, b.reply, options));
  if (b.action === "cancel" && b.id)
    return snapshot(await api.cancel(b.id, options));
  check(
    b.action === "create" &&
      typeof b.prompt === "string" &&
      b.prompt.trim() &&
      b.prompt.length <= 2000,
  );
  check(
    ["image", "video"].includes(b.mode) &&
      ["1:1", "4:5", "16:9", "9:16"].includes(b.ratio),
  );
  const text = `Create or edit one ${b.mode} in ${b.ratio} format. Return the actual media. Keep other details consistent on edits. Brief: ${b.prompt}`;
  const content = [{ type: "input_text", text }];
  if (b.file) content.push(await reference(client, b.file));
  const request = { input: [{ role: "user", content }] };
  if (b.id) request.previous_response_id = b.id;
  return snapshot(await api.create(request, options));
}
