const mongoose = require("mongoose");
const File = require("../models/file");

/**
 * Who may see a document: the person who uploaded it, or anyone listed
 * as a signing party (matched by user id, or by email for invitees who
 * had no account when the invite was sent).
 */
function canAccess(file, user) {
  if (!file || !user) return false;
  if (file.createdBy && String(file.createdBy._id || file.createdBy) === String(user.id)) {
    return true;
  }
  const email = (user.email || "").toLowerCase();
  return (file.signingParties || []).some(
    (p) =>
      (p.user && String(p.user._id || p.user) === String(user.id)) ||
      (p.email && p.email.toLowerCase() === email)
  );
}

function isOwner(file, user) {
  return !!file && !!user && String(file.createdBy._id || file.createdBy) === String(user.id);
}

/**
 * Loads a file by id and checks access in one place, so every controller
 * that touches a document goes through the same rule.
 * Returns { file } on success or { status, message } on failure.
 */
async function loadAccessibleFile(id, user, { ownerOnly = false } = {}) {
  if (!mongoose.isValidObjectId(id)) {
    return { status: 400, message: "Invalid document id" };
  }
  const file = await File.findById(id);
  if (!file) return { status: 404, message: "Document not found" };

  const allowed = ownerOnly ? isOwner(file, user) : canAccess(file, user);
  // 404 rather than 403 so ids of other people's documents can't be probed
  if (!allowed) return { status: 404, message: "Document not found" };

  return { file };
}

module.exports = { canAccess, isOwner, loadAccessibleFile };
