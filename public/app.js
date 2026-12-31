import { photos } from "./photos.js";
const $ = (id) => document.getElementById(id);
const el = (tag, text = "", className = "") =>
  Object.assign(document.createElement(tag), { textContent: text, className });
const button = (text, action) =>
  Object.assign(el("button", text), { type: "button", onclick: action });
const promptBox = $("prompt");
const presets = [
  [
    "Golden hour",
    "A square glass perfume bottle with a black cap on travertine. Warm afternoon light, long diagonal shadows, beige plaster wall.",
  ],
  [
    "In motion",
    "Float a burnt orange suede sneaker above a powder blue floor. Freeze it mid-step with a soft shadow underneath.",
  ],
  [
    "Ice cold",
    "Close-up of a silver soda can with a lime green stripe nestled in crushed ice and fresh limes. Show beads of condensation.",
  ],
];
presets.forEach(([name, brief], i) => {
  const card = button("", () => {
    promptBox.value = brief;
    promptBox.focus();
  });
  card.className = "card";
  card.append(
    Object.assign(el("img"), { src: photos[i], alt: "" }),
    el("b", name),
  );
  $("cards").append(card);
});
let chats = JSON.parse(localStorage.getItem("still-v1") || "[]");
let chat = chats[0] || { turns: [] },
  busy = false,
  timer,
  ready = false;
const last = () => chat.turns.at(-1);
const running = (r) =>
  ["queued", "in_progress"].includes(r?.status) && !r.question && !r.blocked;
const tell = (text) => ($("notice").textContent = text);
function save() {
  chats = [chat, ...chats.filter((c) => c !== chat)].slice(0, 30);
  try {
    localStorage.setItem("still-v1", JSON.stringify(chats));
  } catch {
    tell("History storage full. Save this result now.");
  }
}
function resetFile() {
  $("file").value = "";
  $("attachment").hidden = true;
}
$("attach").onclick = () => $("file").click();
$("attachment").onclick = resetFile;
$("file").onchange = () => {
  const file = $("file").files[0];
  if (file) {
    if (
      file.size > 10000000 ||
      !["image/jpeg", "image/png", "image/webp", "video/mp4"].includes(
        file.type,
      )
    ) {
      resetFile();
      tell("Choose a JPEG, PNG, WebP or MP4 under 10 MB.");
      return;
    }
    $("attachment").textContent = file.name + " ×";
    $("attachment").hidden = false;
    tell("");
  } else resetFile();
};
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the attachment."));
    reader.readAsDataURL(file);
  });
}
function ask(q, box) {
  box.append(el("p", q.prompt));
  const reply = (answer) =>
    send({
      action: "answer",
      id: last().result.id,
      reply: { input_request_id: q.id, answer },
    });
  if (q.kind === "approval") {
    for (const decision of q.accepted_answers)
      box.append(
        button(decision === "approve" ? "Approve" : "Reject", () =>
          reply({ kind: "approval", decision }),
        ),
      );
    return;
  }
  const form = el("form");
  const readers = q.questions.map((question) => {
    form.append(el("p", question.text));
    const options = question.options.map((option) => {
      const input = Object.assign(el("input"), {
        type: question.multiple ? "checkbox" : "radio",
        name: question.id,
        value: option.id,
      });
      const label = el("label", option.label);
      label.prepend(input);
      form.append(label);
      return input;
    });
    const field = Object.assign(el("input"), {
      type: "text",
      placeholder: "Your answer",
    });
    if (question.allow_text) form.append(field);
    return () => ({
      question_id: question.id,
      selected_option_ids: options.filter((i) => i.checked).map((i) => i.value),
      text: field.value.trim() || undefined,
    });
  });
  form.append(el("button", "Continue", "primary"));
  form.onsubmit = (e) => {
    e.preventDefault();
    const answers = readers.map((read) => read());
    if (answers.some((a) => !a.text && !a.selected_option_ids.length))
      return tell("Answer each question to continue.");
    reply({ kind: "answers", answers });
  };
  box.append(form);
}
function draw() {
  document.body.classList.toggle("chat", !!last());
  $("thread").replaceChildren();
  for (const turn of chat.turns) {
    const r = turn.result;
    const user = el("div", turn.prompt, "user");
    user.append(
      el(
        "small",
        [turn.mode, turn.ratio, turn.name].filter(Boolean).join(" · "),
      ),
    );
    const box = el("div", r?.text || "", "agent");
    $("thread").append(user, box);
    if (!r) {
      box.append(el("span", "Sending brief…", "busy"));
      continue;
    }
    for (const m of r.media) {
      const media = el(m.type === "video" ? "video" : "img");
      media.controls = true;
      media.alt = "Generated product shot";
      media.src = m.url;
      media.onerror = () =>
        media.replaceWith(
          el("p", "Preview unavailable. The file link may have expired."),
        );
      box.append(
        media,
        Object.assign(el("a", "Open original ↗"), {
          target: "_blank",
          rel: "noopener",
          href: m.url,
        }),
      );
    }
    if (r.question) ask(r.question, box);
    else if (r.blocked)
      box.append(
        el(
          "p",
          "An action is pending in fal Agent. Check the conversation there.",
        ),
      );
    else if (running(r)) {
      box.append(
        el(
          "p",
          r.activity ||
            (r.status === "queued"
              ? "Queued at fal"
              : "Working on your brief…"),
          "busy",
        ),
      );
      box.append(button("Stop", () => send({ action: "cancel", id: r.id })));
    } else if (r.status !== "completed") {
      box.append(
        el("p", [r.status, r.failure].filter(Boolean).join(" · ")),
        button("Edit brief", () => {
          promptBox.value = turn.prompt;
          promptBox.focus();
        }),
      );
    } else if (!r.media.length && !r.text)
      box.append(el("p", "No viewable result. Try a more specific brief."));
    if (r.cost != null)
      box.append(el("small", "Cost · $" + Number(r.cost).toFixed(4)));
  }
  const r = last()?.result;
  $("send").disabled = busy || running(r) || !!r?.question;
  $("history").disabled = $("fresh").disabled = busy;
  promptBox.placeholder = last()
    ? "Describe what to change…"
    : "A silver watch on black slate, lit from the side…";
}
function observe() {
  clearTimeout(timer);
  if (running(last()?.result))
    timer = setTimeout(
      () => send({ action: "read", id: last().result.id }),
      2200,
    );
}
async function send(body, turn) {
  if (busy) return;
  busy = true;
  clearTimeout(timer);
  tell("");
  if (turn) chat.turns.push(turn);
  draw();
  if (turn) window.scrollTo(0, document.body.scrollHeight);
  try {
    if (body.action !== "read") body.key ??= crypto.randomUUID();
    const response = await fetch("/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    last().result = result;
    if (turn) {
      promptBox.value = "";
      resetFile();
    }
    save();
    observe();
  } catch (error) {
    if (turn) chat.turns.pop();
    tell(error.message + " ");
    $("notice").append(
      button(body.action === "read" ? "Reconnect" : "Retry request", () =>
        send(body, turn),
      ),
    );
  } finally {
    busy = false;
    draw();
    if (!running(last()?.result))
      window.scrollTo(0, document.body.scrollHeight);
  }
}
$("composer").onsubmit = async (e) => {
  e.preventDefault();
  if (!ready) return $("info").showModal();
  const prompt = promptBox.value.trim();
  if (!prompt) return promptBox.focus();
  const file = $("file").files[0];
  const turn = {
    prompt,
    mode: $("mode").value,
    ratio: $("ratio").value,
    name: file?.name,
  };
  const id = chat.turns.findLast((t) => t.result?.status === "completed")
    ?.result.id;
  try {
    await send(
      {
        action: "create",
        id,
        ...turn,
        file: file ? await readFile(file) : undefined,
      },
      turn,
    );
  } catch (error) {
    tell(error.message);
  }
};
promptBox.onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!$("send").disabled) $("composer").requestSubmit();
  }
};
function openChat(next) {
  chat = next;
  $("drawer").close();
  $("mode").value = last()?.mode || "image";
  $("ratio").value = last()?.ratio || "1:1";
  promptBox.value = "";
  resetFile();
  tell("");
  draw();
  observe();
  window.scrollTo(0, document.body.scrollHeight);
}
$("fresh").onclick = () => openChat({ turns: [] });
$("history").onclick = () => {
  $("list").replaceChildren(
    ...chats.map((c) => button(c.turns[0].prompt, () => openChat(c))),
  );
  if (!chats.length)
    $("list").append(el("p", "Your first brief will appear here."));
  $("drawer").showModal();
};
for (const close of document.querySelectorAll(".close"))
  close.onclick = () => close.parentElement.close();
$("setup").onclick = () => $("info").showModal();
ready = await fetch("/config")
  .then((r) => r.json())
  .then((c) => c.ready)
  .catch(() => false);
$("connection").textContent = ready
  ? "Key configured."
  : "A fal key is required to generate media.";
$("setup").textContent = ready
  ? "fal Agent · Key configured"
  : "Connect fal Agent";
$("setup").classList.toggle("ready", ready);
openChat(chat);
