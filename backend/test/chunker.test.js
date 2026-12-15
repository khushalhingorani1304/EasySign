const test = require("node:test");
const assert = require("node:assert");
const { chunkPages } = require("../ai/chunker");

test("chunks never cross pages and keep page numbers", () => {
  const pages = [
    { page: 1, text: "First sentence. Second sentence." },
    { page: 2, text: "Third sentence on page two." },
  ];
  const chunks = chunkPages(pages, { maxChars: 100 });
  assert.deepStrictEqual(chunks.map((c) => c.page), [1, 2]);
  assert.ok(chunks[0].text.includes("Second sentence"));
  assert.ok(!chunks[0].text.includes("Third"));
});

test("long pages are split with overlap and unique ids", () => {
  const sentence = "The Supplier shall deliver the goods within thirty days of the order date. ";
  const chunks = chunkPages([{ page: 3, text: sentence.repeat(30) }], { maxChars: 300, overlapChars: 80 });
  assert.ok(chunks.length > 3);
  assert.ok(chunks.every((c) => c.text.length <= 300 + 80 + sentence.length));
  assert.strictEqual(new Set(chunks.map((c) => c.id)).size, chunks.length);
  assert.ok(chunks.every((c) => c.id.startsWith("p3-")));
});

test("empty pages produce no chunks", () => {
  assert.deepStrictEqual(chunkPages([{ page: 1, text: "   " }]), []);
});
