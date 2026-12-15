const test = require("node:test");
const assert = require("node:assert");
const { verifyQuote } = require("../ai/grounding");

const pages = [
  { page: 1, text: "This Agreement starts on 1 April 2026." },
  { page: 2, text: "The Client shall pay each invoice within ninety (90) days of receipt.\nLate payments accrue interest at 5% per month." },
];

test("exact quote on the claimed page is verified", () => {
  const r = verifyQuote("The Client shall pay each invoice within ninety (90) days of receipt.", 2, pages);
  assert.deepStrictEqual(r, { verified: true, page: 2, score: 1 });
});

test("formatting differences do not break the match", () => {
  const r = verifyQuote("the client SHALL pay   each invoice within ninety (90) days", 2, pages);
  assert.strictEqual(r.verified, true);
});

test("wrong page number is corrected", () => {
  const r = verifyQuote("Late payments accrue interest at 5% per month", 1, pages);
  assert.strictEqual(r.verified, true);
  assert.strictEqual(r.page, 2);
});

test("invented text is rejected", () => {
  const r = verifyQuote("The Supplier may terminate at any time without notice", 2, pages);
  assert.strictEqual(r.verified, false);
});

test("quotes that are too short are rejected", () => {
  assert.strictEqual(verifyQuote("interest", 2, pages).verified, false);
});
