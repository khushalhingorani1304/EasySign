#!/usr/bin/env node
/**
 * Evaluation harness for the contract reviewer.
 *
 * Runs the real pipeline (real model, real prompts) over labelled
 * contracts in eval/contracts and scores it against eval/labels.json:
 *
 *   clause precision / recall  right clause found, quoting the right passage
 *   risk accuracy              risk level matches the label (on found clauses)
 *   high-risk recall           labelled-high clauses that were flagged high
 *   hallucinations caught      model quotes rejected by the citation check
 *   Q&A accuracy               answerable questions answered with a cited
 *                              passage; unanswerable ones refused
 *
 * Usage:
 *   LLM_API_KEY=... LLM_MODEL=gpt-4o-mini node eval/run.js
 *   node eval/run.js --min-recall 0.8      (exit 1 if recall drops below)
 *
 * Results are printed and written to eval/results.md.
 */
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { reviewContract } = require("../ai/reviewer");
const { answerQuestion } = require("../ai/qa");
const { createLLMClient } = require("../ai/llm");
const { normalize } = require("../ai/grounding");
const { PROMPT_VERSION } = require("../ai/prompts");

const DIR = __dirname;
const labels = JSON.parse(fs.readFileSync(path.join(DIR, "labels.json"), "utf8")).contracts;

function loadPages(file) {
  const raw = fs.readFileSync(path.join(DIR, "contracts", file), "utf8").replace(/\r\n/g, "\n");
  return raw.split(/^\\f$/m).map((text, i) => ({ page: i + 1, text: text.trim() }));
}

const contains = (text, phrase) => normalize(text).includes(normalize(phrase));
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "n/a");

async function main() {
  const minRecall = Number(process.argv[process.argv.indexOf("--min-recall") + 1]) || 0;
  const llm = createLLMClient();
  if (!process.env.LLM_API_KEY && !/localhost|127\.0\.0\.1/.test(process.env.LLM_BASE_URL || "")) {
    console.error("Set LLM_API_KEY (or point LLM_BASE_URL at a local model) to run the eval.");
    process.exit(2);
  }

  const t = { tp: 0, fp: 0, fn: 0, riskOk: 0, highTotal: 0, highHit: 0, rejected: 0, claimed: 0, qOk: 0, qTotal: 0, refuseOk: 0, refuseTotal: 0, ms: 0 };
  const errors = [];

  for (const [file, label] of Object.entries(labels)) {
    const pages = loadPages(file);
    const started = Date.now();
    const review = await reviewContract({ title: file, pages }, { llm });
    t.ms += Date.now() - started;
    t.rejected += review.stats.unverifiedRejected;
    t.claimed += review.stats.clausesFound + review.stats.unverifiedRejected;

    const found = new Map(review.clauses.map((c) => [c.key, c]));
    for (const [key, want] of Object.entries(label.clauses)) {
      const got = found.get(key);
      if (want.risk === "high") t.highTotal++;
      if (got && contains(got.quote, want.mustContain)) {
        t.tp++;
        if (got.risk === want.risk) t.riskOk++;
        else errors.push(`${file} ${key}: risk ${got.risk}, expected ${want.risk}`);
        if (want.risk === "high" && got.risk === "high") t.highHit++;
      } else {
        t.fn++;
        errors.push(`${file} ${key}: ${got ? `wrong passage: "${got.quote}"` : "missed"}`);
      }
    }
    for (const c of review.clauses) {
      if (!label.clauses[c.key]) {
        t.fp++;
        errors.push(`${file} ${c.key}: reported but not in labels ("${c.quote}")`);
      }
    }

    for (const q of label.questions) {
      const r = await answerQuestion(pages, q.q, { llm });
      if (q.answerable) {
        t.qTotal++;
        const ok = r.answer && (contains(r.answer, q.mustContain) || r.citations.some((c) => contains(c.quote, q.mustContain)));
        if (ok) t.qOk++;
        else errors.push(`${file} Q "${q.q}": ${r.answer ? `answer lacked "${q.mustContain}"` : "refused"}`);
      } else {
        t.refuseTotal++;
        if (!r.answer) t.refuseOk++;
        else errors.push(`${file} Q "${q.q}": should refuse, answered "${r.answer}"`);
      }
    }
  }

  const recall = t.tp / (t.tp + t.fn || 1);
  const rows = [
    ["Clause precision", pct(t.tp, t.tp + t.fp)],
    ["Clause recall", pct(t.tp, t.tp + t.fn)],
    ["Risk level accuracy", pct(t.riskOk, t.tp)],
    ["High-risk recall", pct(t.highHit, t.highTotal)],
    ["Model quotes rejected by citation check", `${t.rejected} of ${t.claimed}`],
    ["Answerable questions answered correctly", pct(t.qOk, t.qTotal)],
    ["Unanswerable questions refused", pct(t.refuseOk, t.refuseTotal)],
    ["Model calls", String(llm.usage.calls)],
    ["Tokens (prompt / completion)", `${llm.usage.promptTokens} / ${llm.usage.completionTokens}`],
    ["Avg review time", `${(t.ms / Object.keys(labels).length / 1000).toFixed(1)}s`],
  ];

  const md = [
    `# Eval results`,
    ``,
    `Model: \`${llm.model}\` · prompt v${PROMPT_VERSION} · ${Object.keys(labels).length} contracts · ${new Date().toISOString().slice(0, 10)}`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    ``,
    `## Misses`,
    ``,
    ...(errors.length ? errors.map((e) => `- ${e}`) : ["None."]),
    ``,
  ].join("\n");

  fs.writeFileSync(path.join(DIR, "results.md"), md);
  console.log(md);

  if (recall < minRecall) {
    console.error(`Recall ${recall.toFixed(2)} is below --min-recall ${minRecall}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
