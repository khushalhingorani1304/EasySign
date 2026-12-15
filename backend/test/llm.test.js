const test = require("node:test");
const assert = require("node:assert");
const { createLLMClient } = require("../ai/llm");

function fakeFetch(responses) {
  let i = 0;
  const fn = async () => {
    const r = responses[Math.min(i++, responses.length - 1)];
    return {
      ok: r.status === 200,
      status: r.status,
      text: async () => JSON.stringify(r.body),
      json: async () => r.body,
    };
  };
  fn.calls = () => i;
  return fn;
}

const ok = (content) => ({
  status: 200,
  body: { choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
});

test("parses JSON and tracks token usage", async () => {
  const client = createLLMClient({ apiKey: "k", fetchImpl: fakeFetch([ok('{"a":1}')]) });
  assert.deepStrictEqual(await client.completeJSON({ system: "s", user: "u" }), { a: 1 });
  assert.strictEqual(client.usage.promptTokens, 10);
});

test("strips markdown fences around JSON", async () => {
  const client = createLLMClient({ fetchImpl: fakeFetch([ok('```json\n{"a":2}\n```')]) });
  assert.deepStrictEqual(await client.completeJSON({ system: "s", user: "u" }), { a: 2 });
});

test("retries rate limits and server errors", async () => {
  const f = fakeFetch([{ status: 429, body: {} }, { status: 503, body: {} }, ok('{"done":true}')]);
  const client = createLLMClient({ fetchImpl: f });
  assert.deepStrictEqual(await client.completeJSON({ system: "s", user: "u" }), { done: true });
  assert.strictEqual(f.calls(), 3);
});

test("does not retry client errors", async () => {
  const f = fakeFetch([{ status: 400, body: { error: "bad" } }]);
  const client = createLLMClient({ fetchImpl: f });
  await assert.rejects(client.completeJSON({ system: "s", user: "u" }), /400/);
  assert.strictEqual(f.calls(), 1);
});
