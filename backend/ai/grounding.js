/**
 * Citation check. The model is asked to quote the exact contract text
 * behind every clause it reports. This module confirms the quote really
 * appears on the page it claims, so made-up clauses never reach the user.
 *
 * Matching is done on normalized text (case, whitespace, quote styles and
 * hyphenation differ between PDF extraction and model output). If no exact
 * match exists, a token-overlap score is used to catch small paraphrases.
 */
function normalize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/-\s*\n\s*/g, "")
    .replace(/[^a-z0-9%$₹'"\-.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(text) {
  return normalize(text).split(" ").filter(Boolean);
}

/**
 * Highest share of the quote's words that appear, in order, inside any
 * window of the page of the same length.
 */
function bestWindowOverlap(quoteWords, pageWords) {
  const n = quoteWords.length;
  if (!n || pageWords.length < n) return 0;
  let best = 0;
  for (let start = 0; start + n <= pageWords.length; start++) {
    let hits = 0;
    for (let i = 0; i < n; i++) if (pageWords[start + i] === quoteWords[i]) hits++;
    if (hits > best) best = hits;
    if (best === n) break;
  }
  return best / n;
}

/**
 * @param {string} quote   text the model says it found
 * @param {number} page    page the model says it is on
 * @param {{page:number,text:string}[]} pages
 * @returns {{ verified: boolean, page: number|null, score: number }}
 */
function verifyQuote(quote, page, pages, { minWords = 4, threshold = 0.85 } = {}) {
  const q = normalize(quote);
  const qWords = q.split(" ").filter(Boolean);
  if (qWords.length < minWords) return { verified: false, page: null, score: 0 };

  // Check the claimed page first, then the rest (models often get the
  // page off by one while the quote itself is correct)
  const ordered = [...pages].sort((a, b) => (a.page === page ? -1 : b.page === page ? 1 : 0));

  let best = { verified: false, page: null, score: 0 };
  for (const p of ordered) {
    const pageText = normalize(p.text);
    if (pageText.includes(q)) return { verified: true, page: p.page, score: 1 };
    const score = bestWindowOverlap(qWords, pageText.split(" "));
    if (score > best.score) best = { verified: score >= threshold, page: p.page, score };
  }
  return best;
}

module.exports = { verifyQuote, normalize, words };
