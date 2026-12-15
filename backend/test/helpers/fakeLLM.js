/**
 * Stand-in for the LLM in tests. `respond` receives the prompt and returns
 * the JSON the model would have produced.
 */
function fakeLLM(respond) {
  const calls = [];
  return {
    model: "fake",
    usage: { calls: 0, promptTokens: 0, completionTokens: 0 },
    calls,
    async completeJSON(prompt) {
      calls.push(prompt);
      this.usage.calls++;
      return respond(prompt);
    },
  };
}

module.exports = { fakeLLM };
