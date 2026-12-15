const test = require("node:test");
const assert = require("node:assert");
const { reviewContract } = require("../ai/reviewer");
const { answerQuestion } = require("../ai/qa");
const { fakeLLM } = require("./helpers/fakeLLM");

const pages = [
  { page: 1, text: "SERVICES AGREEMENT between Acme Pvt Ltd and Riya Sharma." },
  {
    page: 2,
    text:
      "The Client shall pay each invoice within ninety (90) days of receipt.\n\n" +
      "Late payments accrue interest at 5% per month.\n\n" +
      "This Agreement is governed by the laws of India and disputes go to courts in Mumbai.",
  },
  { page: 3, text: "All notices under this Agreement must be sent by email to the addresses above." },
];

function respond(prompt) {
  if (prompt.user.startsWith("Clause type: Payment terms")) {
    return { found: true, summary: "Pay within 90 days.", quote: "The Client shall pay each invoice within ninety (90) days of receipt.", page: 2, risk: "low" };
  }
  if (prompt.user.startsWith("Clause type: Late fees")) {
    return { found: true, summary: "5% monthly interest.", quote: "Late payments accrue interest at 5% per month.", page: 2, risk: "medium" };
  }
  if (prompt.user.startsWith("Clause type: Termination")) {
    // hallucinated clause that is not in the document
    return { found: true, summary: "Can end any time.", quote: "Either party may terminate this agreement at any time without notice.", page: 2, risk: "high" };
  }
  if (prompt.user.startsWith("Clause type:")) return { found: false };
  if (prompt.system.includes("overviews")) {
    return { parties: ["Acme Pvt Ltd", "Riya Sharma"], documentType: "Services agreement", summary: "A services deal." };
  }
  if (prompt.user.startsWith("Question: What interest")) {
    const id = prompt.user.match(/id="(p2-c\d+)"/)[1];
    return { answer: "5% per month.", citations: [{ id, quote: "Late payments accrue interest at 5% per month." }] };
  }
  if (prompt.user.startsWith("Question:")) {
    const id = prompt.user.match(/id="(p\d-c\d+)"/)[1];
    return { answer: "Yes, a pet is allowed.", citations: [{ id, quote: "Pets are allowed in the office at all times." }] };
  }
  return {};
}

test("review keeps verified clauses and rejects invented ones", async () => {
  const review = await reviewContract({ title: "Test", pages }, { llm: fakeLLM(respond) });
  const keys = review.clauses.map((c) => c.key);
  assert.ok(keys.includes("payment_terms"));
  assert.ok(keys.includes("late_fees"));
  assert.ok(!keys.includes("termination"), "hallucinated clause must be dropped");
  assert.strictEqual(review.stats.unverifiedRejected, 1);
});

test("rules escalate risk and overall risk is the worst clause", async () => {
  const review = await reviewContract({ title: "Test", pages }, { llm: fakeLLM(respond) });
  const late = review.clauses.find((c) => c.key === "late_fees");
  assert.strictEqual(late.risk, "high");
  assert.strictEqual(review.overallRisk, "high");
  assert.strictEqual(review.clauses[0].risk, "high", "highest risk listed first");
  assert.strictEqual(review.clauses.find((c) => c.key === "payment_terms").risk, "medium");
});

test("documents without text fail with a clear error", async () => {
  await assert.rejects(reviewContract({ pages: [{ page: 1, text: "" }] }, { llm: fakeLLM(respond) }), /No readable text/);
});

test("questions are answered with verified citations", async () => {
  const r = await answerQuestion(pages, "What interest applies to late payment?", { llm: fakeLLM(respond) });
  assert.strictEqual(r.answer, "5% per month.");
  assert.deepStrictEqual(r.citations[0].page, 2);
});

test("answers whose citations are not in the document are refused", async () => {
  const r = await answerQuestion(pages, "Question about invoice pets", { llm: fakeLLM(respond) });
  assert.strictEqual(r.answer, null);
});
