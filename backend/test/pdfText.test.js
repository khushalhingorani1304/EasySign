const test = require("node:test");
const assert = require("node:assert");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const { extractPages } = require("../ai/pdfText");

async function makePdf(pageTexts) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pageTexts) {
    const page = doc.addPage([595, 842]);
    lines.forEach((line, i) => page.drawText(line, { x: 50, y: 780 - i * 20, size: 11, font }));
  }
  return Buffer.from(await doc.save());
}

test("extracts text per page with correct page numbers", async () => {
  const pdf = await makePdf([
    ["SERVICES AGREEMENT", "This agreement is made on 1 April 2026."],
    ["Payment", "The Client shall pay within 30 days."],
    ["Termination", "Either party may terminate with notice."],
  ]);
  const pages = await extractPages(pdf);
  assert.deepStrictEqual(pages.map((p) => p.page), [1, 2, 3]);
  assert.match(pages[1].text, /Client shall pay within 30 days/);
  assert.match(pages[2].text, /terminate with notice/);
  assert.ok(!pages[0].text.includes("Client"));
});

test("keeps separate lines on separate lines", async () => {
  const pages = await extractPages(await makePdf([["Line one", "Line two"]]));
  assert.strictEqual(pages[0].text, "Line one\nLine two");
});

test("a large vertical gap becomes a paragraph break", async () => {
  const { PDFDocument, StandardFonts } = require("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText("First paragraph.", { x: 50, y: 780, size: 11, font });
  page.drawText("Second paragraph.", { x: 50, y: 720, size: 11, font });
  const pages = await extractPages(Buffer.from(await doc.save()));
  assert.strictEqual(pages[0].text, "First paragraph.\n\nSecond paragraph.");
});
