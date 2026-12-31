import { test } from "node:test";
import assert from "node:assert/strict";
import { createFalClient } from "@fal-ai/client";
import { dispatch } from "./studio.js";

const create = {
  action: "create",
  mode: "image",
  ratio: "1:1",
  prompt: "A perfume bottle",
  key: crypto.randomUUID(),
};
function fixture(output = [], pending = []) {
  const calls = [];
  const client = createFalClient({
    credentials: "local:test",
    fetch: async (url, options) => {
      calls.push({
        url: String(url),
        body: options.body && JSON.parse(options.body),
      });
      return Response.json({
        id: "resp_1",
        status: pending.length ? "in_progress" : "completed",
        output,
        usage: null,
        error: null,
        fal: {
          phase: pending.length ? "waiting_for_input" : "finished",
          conversation_id: "chat1",
          sequence_number: 2,
          pending_input_ids: pending,
          final_artifact_ids: [],
        },
      });
    },
  });
  return { client, calls };
}
test("SDK posts the brief and preserves the prior response", async () => {
  const { client, calls } = fixture();
  await dispatch(client, { ...create, id: "resp_0" });
  assert.equal(calls[0].body.previous_response_id, "resp_0");
  assert.match(calls[0].body.input[0].content[0].text, /perfume/);
  assert.match(calls[0].url, /agent-v2\/sdk\/responses/);
});
test("retrieve extracts an image from a fal response", async () => {
  const url = "https://example.org/result.png";
  const { client } = fixture([
    {
      type: "fal.artifact",
      id: "shot",
      kind: "media",
      media_type: "image",
      revision: 1,
      files: [{ role: "original", url, mime_type: "image/png" }],
    },
  ]);
  const r = await dispatch(client, { action: "read", id: "resp_1" });
  assert.deepEqual(r.media, [{ url, type: "image" }]);
});
test("approval pauses and resumes the same response", async () => {
  const { client, calls } = fixture(
    [
      {
        type: "fal.input_request",
        id: "q1",
        kind: "approval",
        status: "pending",
        prompt: "Proceed?",
        accepted_answers: ["approve", "reject"],
      },
    ],
    ["q1"],
  );
  const r = await dispatch(client, create);
  assert.equal(r.question.id, "q1");
  await dispatch(client, {
    ...create,
    action: "answer",
    id: r.id,
    reply: {
      input_request_id: r.question.id,
      answer: { kind: "approval", decision: "reject" },
    },
  });
  assert.match(calls[1].url, /resp_1/);
  assert.equal(calls[1].body.answer.decision, "reject");
});
test("bad input never reaches fal", async () => {
  const { client, calls } = fixture();
  for (const prompt of [" ", "a".repeat(2001)])
    await assert.rejects(dispatch(client, { ...create, prompt }));
  await assert.rejects(
    dispatch(client, { ...create, file: "data:text/html;base64,AAAA" }),
  );
  assert.equal(calls.length, 0);
});
