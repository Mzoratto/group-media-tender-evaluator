import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { extractText as pdfText, getDocumentProxy } from "unpdf";
import type { ExtractedDocument, TextBlock } from "@/domain/quote-check";

// Converts an offer document to located text blocks, locally. Only this text ever goes to an LLM (slice 09).

export type InputFile = { name: string; bytes: Uint8Array };

function formatOf(name: string): ExtractedDocument["format"] {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf" || ext === "docx" || ext === "xlsx") return ext;
  if (ext === "txt") return "text";
  throw new Error(`Unsupported file type: .${ext ?? "?"} (PDF, DOCX, XLSX or pasted text)`);
}

async function pdfBlocks(bytes: Uint8Array): Promise<TextBlock[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await pdfText(pdf, { mergePages: false });
  return text.map((t, i) => ({ location: `p. ${i + 1}`, text: t.trim() }));
}

async function docxBlocks(bytes: Uint8Array): Promise<TextBlock[]> {
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return value
    .split(/\n+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t, i) => ({ location: `¶ ${i + 1}`, text: t }));
}

async function xlsxBlocks(bytes: Uint8Array): Promise<TextBlock[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  const blocks: TextBlock[] = [];
  wb.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        const text = cell.text.trim();
        if (text) blocks.push({ location: `${sheet.name}!${cell.address}`, text });
      });
    });
  });
  return blocks;
}

function textBlocks(bytes: Uint8Array): TextBlock[] {
  return new TextDecoder()
    .decode(bytes)
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t, i) => ({ location: `¶ ${i + 1}`, text: t }));
}

export async function extractText(file: InputFile): Promise<ExtractedDocument> {
  const format = formatOf(file.name);
  const blocks =
    format === "pdf"
      ? await pdfBlocks(file.bytes)
      : format === "docx"
        ? await docxBlocks(file.bytes)
        : format === "xlsx"
          ? await xlsxBlocks(file.bytes)
          : textBlocks(file.bytes);
  return { format, blocks, sha256: createHash("sha256").update(file.bytes).digest("hex") };
}
