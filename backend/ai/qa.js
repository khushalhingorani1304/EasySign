const { chunkPages } = require("./chunker");
const { BM25Index } = require("./bm25");
const { verifyQuote } = require("./grounding");
const { prompts } = require("./prompts");

const NOT_FOUND = "The document doesn't clearly answer this. Try rephrasing, or check the full text.";

/**
 * Answers a question about one contract. An answer is only returned if at
 * least one of its citations is verified against the document text;
 * otherwise the user gets an honest "not found" instead of a guess.
 */
async function answerQuestion(pages, question, { llm, topK = 5 } = {}) {
  const chunks = chunkPages(pages);
  const hits = new BM25Index(chunks).search(question, topK);
  if (!hits.length) return { answer: null, message: NOT_FOUND, citations: [] };

  const raw = await llm.completeJSON(prompts.question(question, hits));
  if (!raw?.answer) return { answer: null, message: NOT_FOUND, citations: [] };

  const byId = new Map(chunks.map((c) => [c.id, c]));
  const citations = [];
  for (const c of Array.isArray(raw.citations) ? raw.citations : []) {
    const chunk = byId.get(c.id);
    if (!chunk || !c.quote) continue;
    const check = verifyQuote(c.quote, chunk.page, pages);
    if (check.verified) citations.push({ quote: c.quote.trim(), page: check.page });
  }

  if (!citations.length) return { answer: null, message: NOT_FOUND, citations: [] };
  return { answer: String(raw.answer).trim(), citations };
}

module.exports = { answerQuestion };
