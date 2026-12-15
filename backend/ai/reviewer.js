const { chunkPages } = require("./chunker");
const { BM25Index } = require("./bm25");
const { verifyQuote } = require("./grounding");
const { CLAUSE_TYPES, SEVERITY, scoreRisk } = require("./clauses");
const { prompts, PROMPT_VERSION } = require("./prompts");
const { mapLimit } = require("./mapLimit");

/**
 * Reviews a contract:
 *   1. split pages into chunks and index them with BM25
 *   2. for each clause type, retrieve the top passages and ask the model
 *      to extract the clause with an exact quote
 *   3. verify each quote against the page text; drop anything unverified
 *   4. combine model risk with rule-based risk
 *   5. write a short overview from the verified clauses only
 *
 * Retrieval keeps each model call small (a few passages instead of the
 * whole contract), which keeps cost flat for long documents.
 */
async function reviewContract({ title = "Untitled", pages }, { llm, topK = 4, concurrency = 3 } = {}) {
  const started = Date.now();
  const chunks = chunkPages(pages);
  if (!chunks.length) {
    const err = new Error("No readable text in this document (it may be a scanned image)");
    err.code = "NO_TEXT";
    throw err;
  }
  const index = new BM25Index(chunks);

  const results = await mapLimit(CLAUSE_TYPES, concurrency, async (type) => {
    const hits = index.search(`${type.query} ${type.label}`, topK);
    if (!hits.length) return { key: type.key, label: type.label, found: false };

    const raw = await llm.completeJSON(prompts.clauseExtraction(type, hits));
    if (!raw?.found || !raw.quote) return { key: type.key, label: type.label, found: false };

    const check = verifyQuote(raw.quote, Number(raw.page), pages);
    if (!check.verified) {
      // The model claimed a clause but its quote isn't in the document
      return { key: type.key, label: type.label, found: false, rejected: true, rejectedQuote: raw.quote };
    }

    const risk = scoreRisk(type.key, raw.quote, raw.risk);
    return {
      key: type.key,
      label: type.label,
      found: true,
      summary: String(raw.summary || "").trim(),
      quote: raw.quote.trim(),
      page: check.page,
      matchScore: Number(check.score.toFixed(2)),
      risk: risk.level,
      riskReasons: [raw.riskReason, ...risk.ruleReasons].filter(Boolean),
    };
  });

  const clauses = results.filter((r) => r.found);
  const missing = results.filter((r) => !r.found).map((r) => r.label);
  const rejected = results.filter((r) => r.rejected).length;

  const ov = await llm.completeJSON(prompts.overview(title, pages[0]?.text || "", clauses));

  const overallRisk = clauses.reduce(
    (worst, c) => (SEVERITY[c.risk] > SEVERITY[worst] ? c.risk : worst),
    "low"
  );

  return {
    overview: {
      documentType: ov?.documentType || "Contract",
      parties: Array.isArray(ov?.parties) ? ov.parties.slice(0, 6) : [],
      summary: ov?.summary || "",
    },
    overallRisk,
    clauses: clauses.sort((a, b) => SEVERITY[b.risk] - SEVERITY[a.risk]),
    missing,
    stats: {
      pages: pages.length,
      chunks: chunks.length,
      clausesChecked: CLAUSE_TYPES.length,
      clausesFound: clauses.length,
      unverifiedRejected: rejected,
      durationMs: Date.now() - started,
      model: llm.model,
      promptVersion: PROMPT_VERSION,
    },
  };
}

module.exports = { reviewContract };
