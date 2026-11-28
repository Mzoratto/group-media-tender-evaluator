import { describe, expect, it } from "vitest";
import { checkExtractedText, checkPastedText, checkUploadFile, MAX_UPLOAD_BYTES } from "./upload-rules";

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const PDF = bytes("%PDF-1.7");
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]);

describe("checkUploadFile", () => {
  it("accepts a PDF, DOCX or XLSX whose first bytes match its extension", () => {
    expect(checkUploadFile({ name: "offer.pdf", size: 1000, head: PDF })).toEqual({ ok: true, value: "pdf" });
    expect(checkUploadFile({ name: "Offer.DOCX", size: 1000, head: ZIP })).toEqual({ ok: true, value: "docx" });
    expect(checkUploadFile({ name: "rates.xlsx", size: MAX_UPLOAD_BYTES, head: ZIP })).toEqual({ ok: true, value: "xlsx" });
  });

  it("rejects other extensions and names without one", () => {
    for (const name of ["offer.doc", "offer.txt", "offer", "offer.pdf.exe"]) {
      const r = checkUploadFile({ name, size: 1000, head: PDF });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/^Unsupported file type/);
    }
  });

  it("rejects a file over 10 MB and an empty file", () => {
    const big = checkUploadFile({ name: "offer.pdf", size: MAX_UPLOAD_BYTES + 1, head: PDF });
    expect(big).toEqual({ ok: false, error: "The file is too large (10.0 MB). The limit is 10 MB." });
    expect(checkUploadFile({ name: "offer.pdf", size: 0, head: new Uint8Array() })).toEqual({ ok: false, error: "The file is empty." });
  });

  it("rejects contents that do not match the extension", () => {
    const zipAsPdf = checkUploadFile({ name: "offer.pdf", size: 1000, head: ZIP });
    expect(zipAsPdf.ok).toBe(false);
    if (!zipAsPdf.ok) expect(zipAsPdf.error).toContain("not a PDF file");
    const pdfAsDocx = checkUploadFile({ name: "offer.docx", size: 1000, head: PDF });
    expect(pdfAsDocx.ok).toBe(false);
    if (!pdfAsDocx.ok) expect(pdfAsDocx.error).toContain("not a DOCX file");
    expect(checkUploadFile({ name: "offer.pdf", size: 1000, head: bytes("%PD") }).ok).toBe(false);
  });
});

describe("checkPastedText", () => {
  it("accepts 200 to 200,000 characters and trims", () => {
    expect(checkPastedText(`  ${"a".repeat(200)}\n`)).toEqual({ ok: true, value: "a".repeat(200) });
    expect(checkPastedText("a".repeat(200_000)).ok).toBe(true);
  });

  it("rejects too short and too long text", () => {
    expect(checkPastedText(`${"a".repeat(199)}   `)).toEqual({ ok: false, error: "Paste at least 200 characters of the offer (now 199)." });
    const long = checkPastedText("a".repeat(200_001));
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.error).toContain("limit is 200,000");
  });
});

describe("checkExtractedText", () => {
  const block = (n: number) => ({ location: "p. 1", text: "x".repeat(n) });

  it("accepts up to 150,000 characters of text", () => {
    expect(checkExtractedText([block(100_000), block(50_000)])).toEqual({ ok: true, value: 150_000 });
  });

  it("rejects more than 150,000 characters (cost control) and a document without text", () => {
    const r = checkExtractedText([block(100_000), block(50_001)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("150,001 characters");
    expect(checkExtractedText([]).ok).toBe(false);
  });
});
