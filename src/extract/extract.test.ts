import { Document, Packer, Paragraph } from "docx";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import { extractText } from "./index";

// Tiny documents built in the test itself, so extraction is checked against known content and locations.

async function pdfBytes(pages: string[]): Promise<Uint8Array> {
  const doc = new PDFDocument({ info: { CreationDate: new Date("2026-01-01T00:00:00Z") } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on("end", () => resolve()));
  pages.forEach((text, i) => {
    if (i > 0) doc.addPage();
    doc.text(text);
  });
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

async function docxBytes(paragraphs: string[]): Promise<Uint8Array> {
  const doc = new Document({ sections: [{ children: paragraphs.map((p) => new Paragraph(p)) }] });
  return new Uint8Array(await Packer.toBuffer(doc));
}

async function xlsxBytes(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Pricing");
  sheet.getCell("A1").value = "TV CPM (PLN)";
  sheet.getCell("B1").value = "14.71";
  sheet.getCell("B3").value = 600000;
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("extractText", () => {
  it("PDF: one block per page, located as p. N", async () => {
    const doc = await extractText({ name: "offer.pdf", bytes: await pdfBytes(["First page text.", "Clause 7.4 on page two."]) });
    expect(doc.format).toBe("pdf");
    expect(doc.blocks.map((b) => b.location)).toEqual(["p. 1", "p. 2"]);
    expect(doc.blocks[1].text).toContain("Clause 7.4 on page two.");
  });

  it("DOCX: one block per non-empty paragraph, located as ¶ N", async () => {
    const doc = await extractText({ name: "offer.docx", bytes: await docxBytes(["Scope.", "", "Either party may end it with 120 days' notice."]) });
    expect(doc.blocks).toEqual([
      { location: "¶ 1", text: "Scope." },
      { location: "¶ 2", text: "Either party may end it with 120 days' notice." },
    ]);
  });

  it("XLSX: one block per filled cell, located as Sheet!Cell", async () => {
    const doc = await extractText({ name: "offer.xlsx", bytes: await xlsxBytes() });
    expect(doc.blocks).toEqual([
      { location: "Pricing!A1", text: "TV CPM (PLN)" },
      { location: "Pricing!B1", text: "14.71" },
      { location: "Pricing!B3", text: "600000" },
    ]);
  });

  it("pasted text: one block per paragraph separated by blank lines", async () => {
    const bytes = new TextEncoder().encode("First paragraph\nstill first.\n\nSecond.\n");
    const doc = await extractText({ name: "pasted.txt", bytes });
    expect(doc.blocks).toEqual([
      { location: "¶ 1", text: "First paragraph\nstill first." },
      { location: "¶ 2", text: "Second." },
    ]);
  });

  it("records a SHA-256 of the original bytes", async () => {
    const doc = await extractText({ name: "a.txt", bytes: new TextEncoder().encode("abc") });
    expect(doc.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("rejects an unsupported file type", async () => {
    await expect(extractText({ name: "offer.pptx", bytes: new Uint8Array([1]) })).rejects.toThrow(/Unsupported/);
  });
});
