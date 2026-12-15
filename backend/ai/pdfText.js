// Requiring the inner module skips pdf-parse's index.js, which tries to
// read a bundled test PDF when loaded outside its own package.
const pdfParse = require("pdf-parse/lib/pdf-parse.js");

/**
 * Extracts text page by page. Page numbers matter here: every clause the
 * reviewer reports has to point back to the page it came from.
 *
 * @param {Buffer} buffer raw PDF bytes
 * @returns {Promise<{ page: number, text: string }[]>}
 */
async function extractPages(buffer) {
  const pages = [];

  await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent({ normalizeWhitespace: true });
      let lastY = null;
      let text = "";
      for (const item of content.items) {
        // pdf.js gives text runs with coordinates; a change in y means a new line
        const y = item.transform[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) text += "\n";
        else if (lastY !== null) text += " ";
        text += item.str;
        lastY = y;
      }
      pages.push({ page: pageData.pageIndex + 1, text: cleanText(text) });
      return text;
    },
  });

  // pagerender can resolve out of order
  return pages.sort((a, b) => a.page - b.page);
}

function cleanText(text) {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

module.exports = { extractPages, cleanText };
