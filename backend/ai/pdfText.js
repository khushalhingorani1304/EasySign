/**
 * Extracts text page by page. Page numbers matter here: every clause the
 * reviewer reports has to point back to the page it came from.
 *
 * Uses Mozilla's pdf.js (the same engine Firefox uses to render PDFs).
 * It ships as an ES module, so it is loaded with a dynamic import.
 */
let pdfjsPromise;
function loadPdfjs() {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjsPromise;
}

/**
 * @param {Buffer} buffer raw PDF bytes
 * @returns {Promise<{ page: number, text: string }[]>}
 */
async function extractPages(buffer) {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false, // never evaluate code embedded in a PDF
    disableFontFace: true,
    verbosity: 0,
  }).promise;

  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push({ page: n, text: cleanText(joinItems(content.items)) });
      page.cleanup();
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

// pdf.js returns positioned text runs. A change in y means a new line;
// a gap much taller than the text means a new paragraph, which the
// chunker uses as a natural split point.
function joinItems(items) {
  let lastY = null;
  let lastHeight = 10;
  let text = "";
  // Ensure the text ends with at least n newlines
  const newline = (n) => {
    if (!text) return;
    text = text.replace(/[ \t]+$/, "");
    const existing = text.match(/\n*$/)[0].length;
    if (existing < n) text += "\n".repeat(n - existing);
  };

  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const y = item.transform[5];
    if (item.str.trim() && lastY !== null) {
      const gap = Math.abs(y - lastY);
      if (gap > lastHeight * 1.9) newline(2);
      else if (gap > 2) newline(1);
      else if (!/\s$/.test(text) && !item.str.startsWith(" ")) text += " ";
    }
    text += item.str;
    if (item.str.trim()) {
      lastY = y;
      lastHeight = item.height || lastHeight;
    }
    if (item.hasEOL) newline(1);
  }
  return text;
}

function cleanText(text) {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

module.exports = { extractPages, cleanText };
