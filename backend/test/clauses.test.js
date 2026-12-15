const test = require("node:test");
const assert = require("node:assert");
const { scoreRisk } = require("../ai/clauses");

test("rules raise risk above the model's opinion", () => {
  const r = scoreRisk("late_fees", "Late payments accrue interest at 5% per month.", "low");
  assert.strictEqual(r.level, "high");
  assert.strictEqual(r.ruleReasons.length, 1);
});

test("model risk is kept when no rule fires", () => {
  assert.strictEqual(scoreRisk("governing_law", "Laws of India apply.", "medium").level, "medium");
});

test("long payment windows are flagged", () => {
  assert.strictEqual(scoreRisk("payment_terms", "payable within 90 days of invoice", "low").level, "medium");
  assert.strictEqual(scoreRisk("payment_terms", "payable within ninety (90) days of invoice", "low").level, "medium");
  assert.strictEqual(scoreRisk("payment_terms", "net 120 business days", "low").level, "medium");
  assert.strictEqual(scoreRisk("payment_terms", "payable within 30 days of invoice", "low").level, "low");
  assert.strictEqual(scoreRisk("payment_terms", "payable within thirty (30) days", "low").level, "low");
  assert.strictEqual(scoreRisk("payment_terms", "payable within 60 days", "low").level, "low");
});

test("unknown risk values fall back to low", () => {
  assert.strictEqual(scoreRisk("termination", "Either party may end this with notice.", "weird").level, "low");
});
