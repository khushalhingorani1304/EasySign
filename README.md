# EasySign

Document e-signing platform with **AI contract review**: before you sign, it finds the key clauses, flags the risky ones, and quotes the exact text and page for every finding. Then you can ask questions about the contract and get answers with citations.

**Stack:** React · Node.js / Express · MongoDB · pdf-lib · pdf.js · Cloudinary · any OpenAI-compatible LLM

## Features

**Signing**
- Upload PDFs, draw a signature, and place it at exact coordinates on any page
- Invite others by email; tracks who has signed (Pending → Partially Signed → Completed)
- JWT auth; every document route checks that the user is the owner or an invited signer

**AI contract review**
- Detects 10 clause types: payment terms, late fees, termination, auto-renewal, liability cap, indemnification, confidentiality, non-compete, IP ownership, governing law
- Every quote the model returns is **verified against the page text**; clauses with quotes that aren't in the document are dropped, so hallucinated clauses never reach the user
- Risk = the stricter of the model's judgment and deterministic rules (e.g. "late interest ≥ 3% per month", "payment window > 60 days", including numbers written in words)
- Q&A over the contract that **refuses** when no cited passage supports an answer
- Contract text is treated as untrusted input; prompts guard against instructions hidden in documents

## How the review works

```
PDF ──► pdf.js text per page ──► page-bounded chunks ──► BM25 index
                                                            │
          for each clause type: top-k passages ◄────────────┘
                     │
                     ▼
         LLM: extract clause + exact quote (JSON)
                     │
                     ▼
    verify quote on page ──✗──► drop (counted as rejected)
                     │✓
                     ▼
   rule-based risk ∪ model risk ──► overview ──► stored review
```

- **Background jobs:** reviews run on a worker, not in the request. Jobs live in MongoDB, are claimed atomically (safe with several instances), retried with exponential backoff, and recovered if a worker dies mid-job. Permanent errors (not a PDF, no text) fail fast.
- **Caching:** keyed by `sha256(pdf) + model + prompt version`, so the same template sent to many people is reviewed once, and changing a prompt invalidates old results.
- **Rate limiting:** per-user token bucket (bursts allowed, sustained rate capped) on review and Q&A endpoints to bound LLM spend.
- **Provider-agnostic:** any OpenAI-compatible API (OpenAI, Groq, OpenRouter, local Ollama) via env vars, with timeouts and retries on 429/5xx.

## Evaluation

`backend/eval` has labelled contracts (freelance, SaaS, rental) with ground truth for clauses, risk levels and questions, including questions the contract **can't** answer. The harness reports clause precision/recall, risk accuracy, high-risk recall, quotes rejected by the citation check, Q&A accuracy, refusal rate and token usage.

```bash
cd backend
LLM_API_KEY=... LLM_MODEL=gpt-4o-mini npm run eval   # writes eval/results.md
```

CI runs it on push when an `LLM_API_KEY` secret is set, and fails if clause recall drops below 0.75.

## API

| Method | Route | |
| --- | --- | --- |
| POST | `/api/v1/easysign/review/:fileId` | Queue a review (202), or return the finished one. `?force=true` re-runs |
| GET | `/api/v1/easysign/review/:fileId` | Status and result |
| POST | `/api/v1/easysign/review/:fileId/ask` | `{ "question": "..." }` → answer with page citations, or a refusal |

Plus the signing routes in [`backend/routes/EasySign.js`](backend/routes/EasySign.js).

## Run locally

```bash
# backend
cd backend
cp .env.example .env      # MongoDB URL, JWT secret, Cloudinary, SMTP, LLM settings
npm install
npm run dev               # API + review worker on :4000

# frontend
cd frontend
npm install
npm run dev               # http://localhost:5173
```

Set `RUN_WORKER=false` to run the API and the worker as separate processes.

## Tests

```bash
cd backend && npm test
```

Covers chunking, BM25 ranking, quote verification, risk rules, the LLM client's retry logic, the rate limiter, the job worker (concurrency, retries, permanent failures), PDF extraction, and the review pipeline with a fake model, including the case where the model makes up a clause.
