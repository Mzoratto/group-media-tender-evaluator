import type { OfferSummary } from "@/db/queries/offers";

/**
 * D28: which source produced an offer's fields and which produced its flags, as two short lines. Contract flags
 * always come from the code rules; LLM flag suggestions, when the offer has any, are named beside them.
 */
export function provenanceText(extractionLabel: string, provenance: OfferSummary["provenance"]): { fields: string; flags: string } {
  return {
    fields: `Fields: ${extractionLabel}`,
    flags: provenance.flagsLabel === null ? "Flags: code rules" : `Flags: code rules; suggestions ${provenance.flagsLabel}`,
  };
}
