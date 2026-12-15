/**
 * The clause types the reviewer looks for. Each one has:
 *  - query: words used to retrieve candidate passages with BM25
 *  - question: what the model must extract
 *  - rules: deterministic checks that raise risk regardless of what the
 *    model says, so the important flags don't depend on model judgment
 */
const SEVERITY = { low: 1, medium: 2, high: 3 };

const CLAUSE_TYPES = [
  {
    key: "payment_terms",
    label: "Payment terms",
    query: "payment pay invoice fee due days amount compensation",
    question: "When and how much must be paid, and within how many days of invoice?",
    rules: [
      { test: /(within|net)\s+(?:(?:seventy|eighty|ninety|one hundred)[\w\- ]*?\s*(?:\(\d+\))?|\(?(?:6[1-9]|[7-9]\d|1\d\d)\)?)\s*(?:calendar\s+|business\s+)?days/i, severity: "medium", reason: "Payment window longer than 60 days" },
    ],
  },
  {
    key: "late_fees",
    label: "Late fees and interest",
    query: "late payment interest penalty overdue per month",
    question: "What penalty or interest applies to late payment?",
    rules: [
      { test: /([3-9]|\d{2,})(\.\d+)?\s*%\s*(per|a|each)\s*month/i, severity: "high", reason: "Late interest of 3% or more per month" },
    ],
  },
  {
    key: "termination",
    label: "Termination",
    query: "terminate termination notice convenience breach cure period",
    question: "How can each party end the agreement, and with how much notice?",
    rules: [
      { test: /terminate[^.]{0,80}(at any time|without (cause|notice))/i, severity: "medium", reason: "One side can end the agreement at any time" },
    ],
  },
  {
    key: "auto_renewal",
    label: "Automatic renewal",
    query: "renew renewal automatically successive term unless notice",
    question: "Does the agreement renew automatically, and how do you opt out?",
    rules: [
      { test: /automatic(ally)?\s+renew/i, severity: "medium", reason: "Renews automatically unless cancelled in time" },
    ],
  },
  {
    key: "liability_cap",
    label: "Limitation of liability",
    query: "liability limit limitation aggregate exceed consequential damages",
    question: "Is liability capped? At what amount, and for which party?",
    rules: [
      { test: /unlimited liability|shall not be limited/i, severity: "high", reason: "Liability is not capped" },
    ],
  },
  {
    key: "indemnification",
    label: "Indemnification",
    query: "indemnify indemnification hold harmless defend claims losses",
    question: "Who must cover whose losses or legal claims?",
    rules: [
      { test: /indemnif[^.]{0,120}(any and all|all claims)/i, severity: "high", reason: "Broad indemnity covering any and all claims" },
    ],
  },
  {
    key: "confidentiality",
    label: "Confidentiality",
    query: "confidential information disclose non-disclosure secrecy",
    question: "What must be kept confidential, and for how long?",
    rules: [
      { test: /perpetu|indefinite(ly)?/i, severity: "low", reason: "Confidentiality never expires" },
    ],
  },
  {
    key: "non_compete",
    label: "Non-compete / non-solicit",
    query: "non-compete compete competing solicit employees customers restrict",
    question: "Is either party restricted from competing or hiring after the agreement?",
    rules: [
      { test: /(\b[2-9]|\btwo|\bthree|\bfive)\s*\(?\d?\)?\s*years?/i, severity: "high", reason: "Restriction lasts two years or more" },
    ],
  },
  {
    key: "ip_ownership",
    label: "Intellectual property",
    query: "intellectual property ownership assign rights work product license",
    question: "Who owns the work product and intellectual property?",
    rules: [
      { test: /assign[^.]{0,80}(all|any) (right|intellectual)/i, severity: "medium", reason: "All IP rights are assigned to the other party" },
    ],
  },
  {
    key: "governing_law",
    label: "Governing law and disputes",
    query: "governing law jurisdiction courts arbitration dispute venue",
    question: "Which law applies, and where are disputes resolved?",
    rules: [],
  },
];

/**
 * Applies the deterministic rules to an extracted clause and merges them
 * with the model's own risk level. The stricter of the two wins.
 */
function scoreRisk(clauseType, quote, modelRisk = "low") {
  const type = CLAUSE_TYPES.find((c) => c.key === clauseType);
  const reasons = [];
  let level = SEVERITY[modelRisk] ? modelRisk : "low";

  for (const rule of type?.rules || []) {
    if (rule.test.test(quote)) {
      reasons.push(rule.reason);
      if (SEVERITY[rule.severity] > SEVERITY[level]) level = rule.severity;
    }
  }
  return { level, ruleReasons: reasons };
}

module.exports = { CLAUSE_TYPES, SEVERITY, scoreRisk };
