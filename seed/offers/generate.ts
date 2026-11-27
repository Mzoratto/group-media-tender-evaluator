import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import PDFDocument from "pdfkit";
import { verifyQuote } from "@/domain/quote-check";
import { extractText } from "@/extract";
import { offerDocumentSpecs, type DocSpec, type OfferDocumentSpec } from "../data/offer-documents";
import { HAND_PREPARED_LABEL, type SavedExtraction } from "../extractions/format";

// npm run offers:generate. Renders the four offer documents (deterministic bytes) and writes their
// hand-prepared extractions. Run it after changing seed/data/offer-documents.ts; commit both outputs.

const ROOT = path.join(process.cwd(), "seed");
const FIXED_DATE = new Date("2026-01-01T00:00:00Z");

async function renderPdf(pages: string[][]): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { CreationDate: FIXED_DATE, ModDate: FIXED_DATE, Title: "Offer" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const { promise, resolve } = Promise.withResolvers<void>();
  doc.on("end", () => resolve());
  pages.forEach((lines, i) => {
    if (i > 0) doc.addPage();
    lines.forEach((line, j) => doc.fontSize(j === 0 && i === 0 ? 16 : 10).text(line, { paragraphGap: 6 }));
    doc.fontSize(8).text("Demo with fictional data. Fictional company and figures.", { paragraphGap: 0 });
  });
  doc.end();
  await promise;
  return Buffer.concat(chunks);
}

/** Office files are zips with timestamps; rewrite them so regenerating gives identical bytes. */
async function normaliseZip(bytes: Buffer | ArrayBuffer): Promise<Buffer> {
  const source = await JSZip.loadAsync(bytes);
  const out = new JSZip();
  const names = Object.keys(source.files)
    .filter((n) => !source.files[n].dir)
    .sort();
  for (const name of names) {
    let content: string | Uint8Array = await source.files[name].async("uint8array");
    if (name === "docProps/core.xml") {
      content = new TextDecoder()
        .decode(content)
        .replace(/(<dcterms:(created|modified)[^>]*>)[^<]*(<\/dcterms:\2>)/g, "$12026-01-01T00:00:00Z$3");
    }
    out.file(name, content, { date: FIXED_DATE, createFolders: false });
  }
  return out.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
}

async function renderDocx(paragraphs: string[]): Promise<Buffer> {
  const doc = new Document({
    creator: "Fictional agency (demo)",
    title: "Offer",
    sections: [
      {
        children: [
          ...paragraphs.map((p, i) => new Paragraph(i === 0 ? { text: p, heading: HeadingLevel.TITLE } : { text: p })),
          new Paragraph("Demo with fictional data. Fictional company and figures."),
        ],
      },
    ],
  });
  return normaliseZip(await Packer.toBuffer(doc));
}

async function renderXlsx(sheets: { name: string; cells: [string, string][] }[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Fictional agency (demo)";
  wb.created = FIXED_DATE;
  wb.modified = FIXED_DATE;
  for (const s of sheets) {
    const sheet = wb.addWorksheet(s.name);
    sheet.getColumn(1).width = 34;
    sheet.getColumn(2).width = 70;
    for (const [address, value] of s.cells) sheet.getCell(address).value = value;
  }
  wb.worksheets[0].getCell("A20").value = "Demo with fictional data. Fictional company and figures.";
  return normaliseZip(await wb.xlsx.writeBuffer());
}

function render(doc: DocSpec): Promise<Buffer> {
  if (doc.format === "pdf") return renderPdf(doc.pages);
  if (doc.format === "docx") return renderDocx(doc.paragraphs);
  return renderXlsx(doc.sheets);
}

async function generate(spec: OfferDocumentSpec): Promise<void> {
  const bytes = await render(spec.doc);
  await writeFile(path.join(ROOT, "offers", "files", spec.fileName), bytes);

  // Locate every quote in the text the app itself extracts; a quote that cannot be found is a spec bug.
  const extracted = await extractText({ name: spec.fileName, bytes: new Uint8Array(bytes) });
  const saved: SavedExtraction = {
    label: HAND_PREPARED_LABEL,
    source: spec.fileName,
    fields: spec.fields.map((f) => {
      if (f.quote === null) return { ...f, location: null };
      const check = verifyQuote(extracted, f.quote, null);
      if (check.status !== "verified") throw new Error(`${spec.fileName}: quote for ${f.key} not found: "${f.quote}"`);
      return { ...f, location: check.foundAt };
    }),
  };
  const fixture = path.join(ROOT, "extractions", "hand-prepared", `${spec.agencyKey}.json`);
  await writeFile(fixture, `${JSON.stringify(saved, null, 2)}\n`);
  console.log(`${spec.fileName}: ${extracted.blocks.length} text blocks, ${saved.fields.length} fields`);
}

async function main(): Promise<void> {
  await mkdir(path.join(ROOT, "offers", "files"), { recursive: true });
  await mkdir(path.join(ROOT, "extractions", "hand-prepared"), { recursive: true });
  for (const spec of offerDocumentSpecs()) await generate(spec);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
