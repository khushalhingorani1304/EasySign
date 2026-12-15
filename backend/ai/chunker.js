/**
 * Splits page text into overlapping chunks that never cross a page
 * boundary, so every chunk can be cited by page number.
 *
 * Splits on paragraph breaks first, then sentences, and only cuts mid
 * sentence when a single sentence is longer than the chunk size.
 */
function chunkPages(pages, { maxChars = 900, overlapChars = 150 } = {}) {
  const chunks = [];

  for (const { page, text } of pages) {
    if (!text || !text.trim()) continue;

    const units = splitUnits(text, maxChars);
    let current = "";

    const flush = () => {
      const body = current.trim();
      if (body) chunks.push({ id: `p${page}-c${chunks.filter((c) => c.page === page).length + 1}`, page, text: body });
    };

    for (const unit of units) {
      if (current && current.length + unit.length + 1 > maxChars) {
        flush();
        // carry the tail of the previous chunk so a clause split across
        // two chunks is still retrievable from either one
        current = tail(current, overlapChars) + " " + unit;
      } else {
        current = current ? current + " " + unit : unit;
      }
    }
    flush();
  }

  return chunks;
}

function splitUnits(text, maxChars) {
  const units = [];
  for (const para of text.split(/\n\s*\n/)) {
    const sentences = para.replace(/\n/g, " ").match(/[^.!?;]+[.!?;]+["')\]]*|[^.!?;]+$/g) || [];
    for (let s of sentences) {
      s = s.trim();
      while (s.length > maxChars) {
        units.push(s.slice(0, maxChars));
        s = s.slice(maxChars);
      }
      if (s) units.push(s);
    }
  }
  return units;
}

function tail(text, n) {
  if (text.length <= n) return text;
  const cut = text.slice(-n);
  const space = cut.indexOf(" ");
  return space === -1 ? cut : cut.slice(space + 1);
}

module.exports = { chunkPages };
