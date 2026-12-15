const crypto = require("crypto");
const axios = require("axios");
const Review = require("../models/review");
const File = require("../models/file");
const { extractPages } = require("./pdfText");
const { reviewContract } = require("./reviewer");
const { createLLMClient } = require("./llm");
const { PROMPT_VERSION } = require("./prompts");
const { Worker } = require("./worker");

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const STALE_LOCK_MS = 10 * 60 * 1000; // a worker that died mid-job

function permanent(message) {
  return Object.assign(new Error(message), { permanent: true });
}

/** MongoDB-backed store for the Worker. */
const mongoStore = {
  async claim() {
    const now = new Date();
    // Atomic: only one worker can flip a given job to "running"
    const doc = await Review.findOneAndUpdate(
      {
        $or: [
          { status: "queued", nextRunAt: { $lte: now } },
          { status: "running", lockedAt: { $lt: new Date(now - STALE_LOCK_MS) } },
        ],
      },
      { $set: { status: "running", lockedAt: now }, $inc: { attempts: 1 } },
      { sort: { nextRunAt: 1 }, new: true }
    );
    return doc ? Object.assign(doc, { id: doc._id.toString() }) : null;
  },
  async complete(job, out) {
    await Review.updateOne(
      { _id: job._id },
      { $set: { status: "done", lockedAt: null, error: null, completedAt: new Date(), ...out } }
    );
  },
  async retry(job, err, when) {
    await Review.updateOne({ _id: job._id }, { $set: { status: "queued", lockedAt: null, nextRunAt: when, error: err.message } });
  },
  async fail(job, err) {
    await Review.updateOne({ _id: job._id }, { $set: { status: "failed", lockedAt: null, error: err.message } });
  },
};

function createReviewHandler({ llmFactory = createLLMClient, download = downloadPdf } = {}) {
  return async function handleReview(job) {
    const file = await File.findById(job.file);
    if (!file) throw permanent("Document no longer exists");

    const bytes = await download(file.signedFileUrl || file.fileUrl);
    const llm = llmFactory();

    const hash = crypto.createHash("sha256").update(bytes).digest("hex");
    const cacheKey = `${hash}:${llm.model}:v${PROMPT_VERSION}`;

    const cached = await Review.findOne({ cacheKey, status: "done", _id: { $ne: job._id } }).lean();
    if (cached) {
      return { cacheKey, cacheHit: true, pages: cached.pages, result: cached.result, usage: { calls: 0, promptTokens: 0, completionTokens: 0 } };
    }

    let pages;
    try {
      pages = await extractPages(bytes);
    } catch {
      throw permanent("Could not read this PDF");
    }

    let result;
    try {
      result = await reviewContract({ title: file.title, pages }, { llm });
    } catch (err) {
      if (err.code === "NO_TEXT") throw permanent(err.message);
      throw err;
    }

    return { cacheKey, cacheHit: false, pages, result, usage: { ...llm.usage } };
  };
}

async function downloadPdf(url) {
  if (!url) throw permanent("Document has no file attached");
  const res = await axios.get(url, { responseType: "arraybuffer", timeout: 30_000, maxContentLength: MAX_PDF_BYTES });
  const bytes = Buffer.from(res.data);
  if (bytes.subarray(0, 5).toString() !== "%PDF-") {
    throw permanent("AI review supports PDF documents only");
  }
  return bytes;
}

function startReviewWorker(options = {}) {
  const worker = new Worker({
    store: mongoStore,
    handler: createReviewHandler(),
    concurrency: Number(process.env.REVIEW_CONCURRENCY) || 2,
    ...options,
  });
  worker.start();
  return worker;
}

module.exports = { startReviewWorker, createReviewHandler, mongoStore };
