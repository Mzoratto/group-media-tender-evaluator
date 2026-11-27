import type { TextBlock } from "@/domain/quote-check";

// What a live upload may be (slice 09, pure). Checked before any text extraction or LLM call; the limits keep the
// cost of one upload bounded. Messages are shown to the user as they are.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const PASTE_MIN_CHARS = 200;
export const PASTE_MAX_CHARS = 200_000;
export const EXTRACTED_MAX_CHARS = 150_000;

export type UploadFormat = "pdf" | "docx" | "xlsx";
export type UploadCheck<T> = { ok: true; value: T } | { ok: false; error: string };

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // "PK\x03\x04": DOCX and XLSX are zip packages
/** Bytes of the file start that `checkUploadFile` needs. */
export const MAGIC_BYTES = PDF_MAGIC.length;

const startsWith = (head: Uint8Array, magic: number[]): boolean => magic.every((b, i) => head[i] === b);

function extensionOf(name: string): string | null {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : null;
}

/** One file of at most 10 MB whose extension (pdf, docx, xlsx) matches its first bytes. */
export function checkUploadFile(file: { name: string; size: number; head: Uint8Array }): UploadCheck<UploadFormat> {
  const ext = extensionOf(file.name);
  if (ext !== "pdf" && ext !== "docx" && ext !== "xlsx") {
    return { ok: false, error: `Unsupported file type${ext ? ` (.${ext})` : ""}. Upload a PDF, DOCX or XLSX file, or paste the text.` };
  }
  if (file.size === 0) return { ok: false, error: "The file is empty." };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `The file is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). The limit is 10 MB.` };
  }
  const matches = ext === "pdf" ? startsWith(file.head, PDF_MAGIC) : startsWith(file.head, ZIP_MAGIC);
  if (!matches) {
    return { ok: false, error: `The file's contents are not a ${ext.toUpperCase()} file, although its name ends in .${ext}. Upload the original document.` };
  }
  return { ok: true, value: ext };
}

/** Pasted offer text: 200 to 200,000 characters after trimming. */
export function checkPastedText(text: string): UploadCheck<string> {
  const trimmed = text.trim();
  if (trimmed.length < PASTE_MIN_CHARS) {
    return { ok: false, error: `Paste at least ${PASTE_MIN_CHARS} characters of the offer (now ${trimmed.length}).` };
  }
  if (trimmed.length > PASTE_MAX_CHARS) {
    return { ok: false, error: `The pasted text is too long (${trimmed.length.toLocaleString("en-GB")} characters). The limit is 200,000.` };
  }
  return { ok: true, value: trimmed };
}

/** Cost control: the text read from the document goes to the LLM twice, so it may not exceed 150,000 characters. */
export function checkExtractedText(blocks: readonly TextBlock[]): UploadCheck<number> {
  const chars = blocks.reduce((n, b) => n + b.text.length, 0);
  if (chars === 0) return { ok: false, error: "No text was found in the document (a scanned PDF has no text layer). Paste the text instead." };
  if (chars > EXTRACTED_MAX_CHARS) {
    return {
      ok: false,
      error: `The document has ${chars.toLocaleString("en-GB")} characters of text; the limit for one offer is 150,000. Upload the commercial part only.`,
    };
  }
  return { ok: true, value: chars };
}
