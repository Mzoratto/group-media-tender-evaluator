// Every extracted value carries a verbatim quote. Code, not the model, decides whether that quote really
// occurs in the document text (D19): exact substring after normalising whitespace, quotes and dashes.

export type TextBlock = { location: string; text: string };
export type ExtractedDocument = { format: "pdf" | "docx" | "xlsx" | "text"; blocks: TextBlock[]; sha256: string };

export type QuoteCheck = { status: "verified"; foundAt: string } | { status: "unverified"; foundAt: null };

export function normaliseForQuote(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201a\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Verified at the stated location if it is there, else at the first block that contains it. */
export function verifyQuote(doc: ExtractedDocument, quote: string, location: string | null): QuoteCheck {
  const needle = normaliseForQuote(quote);
  if (needle.length === 0) return { status: "unverified", foundAt: null };
  const contains = (b: TextBlock): boolean => normaliseForQuote(b.text).includes(needle);
  const stated = doc.blocks.find((b) => b.location === location);
  if (stated && contains(stated)) return { status: "verified", foundAt: stated.location };
  const elsewhere = doc.blocks.find(contains);
  return elsewhere ? { status: "verified", foundAt: elsewhere.location } : { status: "unverified", foundAt: null };
}
