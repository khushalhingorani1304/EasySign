const mongoose = require("mongoose");

/**
 * One AI review per document. Doubles as the job record for the
 * background worker (status, attempts, nextRunAt, lockedAt).
 */
const reviewSchema = new mongoose.Schema(
  {
    file: { type: mongoose.Schema.Types.ObjectId, ref: "File", required: true, unique: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    status: { type: String, enum: ["queued", "running", "done", "failed"], default: "queued", index: true },
    attempts: { type: Number, default: 0 },
    nextRunAt: { type: Date, default: Date.now },
    lockedAt: { type: Date, default: null },
    error: { type: String, default: null },

    // sha256 of the PDF bytes + model + prompt version. Identical documents
    // (e.g. the same template sent to many people) are only reviewed once.
    cacheKey: { type: String, index: true },
    cacheHit: { type: Boolean, default: false },

    // Page text is kept so follow-up questions don't re-download the PDF
    pages: [{ _id: false, page: Number, text: String }],
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    usage: {
      calls: Number,
      promptTokens: Number,
      completionTokens: Number,
    },
    completedAt: Date,
  },
  { timestamps: true }
);

reviewSchema.index({ status: 1, nextRunAt: 1 });

module.exports = mongoose.model("Review", reviewSchema);
