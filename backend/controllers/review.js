const Review = require("../models/review");
const { loadAccessibleFile } = require("../utils/access");
const { answerQuestion } = require("../ai/qa");
const { createLLMClient } = require("../ai/llm");

function view(review) {
  return {
    status: review.status,
    error: review.status === "failed" ? review.error : null,
    attempts: review.attempts,
    cacheHit: review.cacheHit,
    result: review.status === "done" ? review.result : null,
    requestedAt: review.createdAt,
    completedAt: review.completedAt || null,
  };
}

// POST /review/:fileId  -> queue a review (202), or return the finished one
exports.requestReview = async (req, res) => {
  try {
    const { file, status, message } = await loadAccessibleFile(req.params.fileId, req.user);
    if (!file) return res.status(status).json({ success: false, message });

    const force = req.query.force === "true";
    let review = await Review.findOne({ file: file._id });

    if (review && review.status === "done" && !force) {
      return res.status(200).json({ success: true, review: view(review) });
    }
    if (review && ["queued", "running"].includes(review.status)) {
      return res.status(202).json({ success: true, review: view(review) });
    }

    review = await Review.findOneAndUpdate(
      { file: file._id },
      {
        $set: {
          requestedBy: req.user.id,
          status: "queued",
          attempts: 0,
          nextRunAt: new Date(),
          error: null,
          result: null,
          cacheHit: false,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(202).json({ success: true, review: view(review) });
  } catch (err) {
    console.error("Request review error:", err);
    return res.status(500).json({ success: false, message: "Could not start the review" });
  }
};

// GET /review/:fileId
exports.getReview = async (req, res) => {
  try {
    const { file, status, message } = await loadAccessibleFile(req.params.fileId, req.user);
    if (!file) return res.status(status).json({ success: false, message });

    const review = await Review.findOne({ file: file._id }).select("-pages");
    if (!review) return res.status(404).json({ success: false, message: "No review yet" });

    return res.status(200).json({ success: true, review: view(review) });
  } catch (err) {
    console.error("Get review error:", err);
    return res.status(500).json({ success: false, message: "Could not load the review" });
  }
};

// POST /review/:fileId/ask  { question }
exports.askQuestion = async (req, res) => {
  try {
    const question = String(req.body?.question || "").trim();
    if (question.length < 3 || question.length > 500) {
      return res.status(400).json({ success: false, message: "Question must be 3-500 characters" });
    }

    const { file, status, message } = await loadAccessibleFile(req.params.fileId, req.user);
    if (!file) return res.status(status).json({ success: false, message });

    const review = await Review.findOne({ file: file._id, status: "done" }).select("pages");
    if (!review) {
      return res.status(409).json({ success: false, message: "Run the AI review on this document first" });
    }

    const result = await answerQuestion(review.pages, question, { llm: createLLMClient() });
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    console.error("Ask question error:", err);
    return res.status(502).json({ success: false, message: "The AI service is unavailable right now" });
  }
};
