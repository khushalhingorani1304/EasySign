const test = require("node:test");
const assert = require("node:assert");
const { BM25Index, tokenize } = require("../ai/bm25");

const docs = [
  { id: "a", text: "Either party may terminate this Agreement with thirty days written notice." },
  { id: "b", text: "This Agreement is governed by the laws of the State of Maharashtra." },
  { id: "c", text: "The Client shall pay all invoices within 45 days of receipt." },
];

test("ranks the matching clause first", () => {
  const index = new BM25Index(docs);
  assert.strictEqual(index.search("termination notice period")[0].doc.id, "a");
  assert.strictEqual(index.search("governing law jurisdiction")[0].doc.id, "b");
  assert.strictEqual(index.search("payment invoice due")[0].doc.id, "c");
});

test("returns nothing for unrelated queries", () => {
  assert.deepStrictEqual(new BM25Index(docs).search("spaceship"), []);
});

test("tokenizer drops stopwords and stems word forms", () => {
  assert.deepStrictEqual(tokenize("The termination"), tokenize("terminations"));
  assert.deepStrictEqual(tokenize("terminate"), tokenize("terminated"));
  assert.deepStrictEqual(tokenize("terminate"), tokenize("termination"));
  assert.deepStrictEqual(tokenize("notice"), tokenize("notices"));
  assert.deepStrictEqual(tokenize("agree"), tokenize("agreement"));
  assert.ok(!tokenize("the and of").length);
});
