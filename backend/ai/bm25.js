/**
 * Small BM25 index for keyword retrieval over contract chunks.
 *
 * Why BM25 and not embeddings: contract clauses use very specific wording
 * ("indemnify", "terminate", "governing law"), keyword ranking does well on
 * that, needs no extra API calls, and makes results easy to explain.
 */
const STOPWORDS = new Set(
  "a an and are as at be by for from has have in is it its of on or that the this to was were will with shall may any such which all not no".split(" ")
);

function tokenize(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem);
}

// Light suffix stripping so "terminate", "termination" and "terminated"
// match. A trailing "e" is dropped last so "notice" and "notices" agree.
function stem(word) {
  if (word.length <= 4) return word;
  const base = word.replace(/(ations?|ions?|ates?|ated|ing|ed|es|s|ly|ments?)$/, "") || word;
  return base.length > 3 ? base.replace(/e$/, "") : base;
}

class BM25Index {
  constructor(docs, { k1 = 1.4, b = 0.75 } = {}) {
    this.k1 = k1;
    this.b = b;
    this.docs = docs;
    this.termFreqs = docs.map((d) => countTerms(tokenize(d.text)));
    this.lengths = this.termFreqs.map((tf) => [...tf.values()].reduce((a, n) => a + n, 0));
    this.avgLength = this.lengths.reduce((a, n) => a + n, 0) / (docs.length || 1);

    this.docFreq = new Map();
    for (const tf of this.termFreqs) {
      for (const term of tf.keys()) this.docFreq.set(term, (this.docFreq.get(term) || 0) + 1);
    }
  }

  idf(term) {
    const n = this.docs.length;
    const df = this.docFreq.get(term) || 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  search(query, k = 5) {
    const terms = [...new Set(tokenize(query))];
    const scored = this.docs.map((doc, i) => {
      const tf = this.termFreqs[i];
      let score = 0;
      for (const term of terms) {
        const f = tf.get(term);
        if (!f) continue;
        const norm = f + this.k1 * (1 - this.b + (this.b * this.lengths[i]) / this.avgLength);
        score += this.idf(term) * ((f * (this.k1 + 1)) / norm);
      }
      return { doc, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}

function countTerms(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

module.exports = { BM25Index, tokenize };
