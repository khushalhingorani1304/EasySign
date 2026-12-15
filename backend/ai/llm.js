/**
 * Thin client for any OpenAI-compatible chat completions API
 * (OpenAI, Groq, Together, OpenRouter, or a local Ollama server).
 * Configured entirely from env so the provider can be swapped without
 * code changes:
 *
 *   LLM_BASE_URL  e.g. https://api.openai.com/v1 or http://localhost:11434/v1
 *   LLM_API_KEY
 *   LLM_MODEL     e.g. gpt-4o-mini, llama-3.1-8b-instant
 */
class LLMError extends Error {
  constructor(message, { status, retryable = false } = {}) {
    super(message);
    this.name = "LLMError";
    this.status = status;
    this.retryable = retryable;
  }
}

function createLLMClient({
  baseUrl = process.env.LLM_BASE_URL || "https://api.openai.com/v1",
  apiKey = process.env.LLM_API_KEY,
  model = process.env.LLM_MODEL || "gpt-4o-mini",
  timeoutMs = Number(process.env.LLM_TIMEOUT_MS) || 60_000,
  maxRetries = 3,
  fetchImpl = fetch,
} = {}) {
  const usage = { calls: 0, promptTokens: 0, completionTokens: 0 };

  async function completeJSON({ system, user, temperature = 0 }) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await requestOnce({ system, user, temperature });
      } catch (err) {
        lastError = err;
        if (!err.retryable || attempt === maxRetries) break;
        // exponential backoff with jitter: ~0.5s, 1s, 2s
        const delay = 500 * 2 ** attempt + Math.random() * 250;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    throw lastError;
  }

  async function requestOnce({ system, user, temperature }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res;
    try {
      res = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model,
          temperature,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
    } catch (err) {
      const reason = err.name === "AbortError" ? `timed out after ${timeoutMs}ms` : err.message;
      throw new LLMError(`LLM request failed: ${reason}`, { retryable: true });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      // 429 and 5xx are worth retrying; 4xx means our request is wrong
      const retryable = res.status === 429 || res.status >= 500;
      throw new LLMError(`LLM returned ${res.status}: ${body.slice(0, 200)}`, { status: res.status, retryable });
    }

    const data = await res.json();
    usage.calls += 1;
    usage.promptTokens += data.usage?.prompt_tokens || 0;
    usage.completionTokens += data.usage?.completion_tokens || 0;

    const content = data.choices?.[0]?.message?.content || "";
    try {
      return JSON.parse(stripFences(content));
    } catch {
      // A malformed answer is usually a one-off, so retry it
      throw new LLMError("LLM returned invalid JSON", { retryable: true });
    }
  }

  return { completeJSON, usage, model };
}

function stripFences(text) {
  return text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

module.exports = { createLLMClient, LLMError };
