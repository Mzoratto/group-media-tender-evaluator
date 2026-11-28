import type { TenderBlinding } from "@/db/queries/blinding";

/**
 * Says who sees what while blind scoring is on (D53), on every tender page. Blinded scorers learn why they see
 * "Bidder A"..; procurement and Legal, who keep the names, learn that scorers do not and that a bidder offering for a
 * single country may still be recognised from its country. Nothing once scores are locked: names are back for all.
 */
export function BlindScoringBanner({ blinding }: { blinding: TenderBlinding }) {
  const { state, viewerBlinded } = blinding;
  if (!state.blindMode || state.scoresLocked) return null;
  return (
    <p role="note" aria-label="Blind scoring" className="rounded-card bg-ask-bg p-3 text-sm text-ask-fg print:hidden">
      <span className="font-extrabold">Blind scoring is on. </span>
      {viewerBlinded
        ? "You see the bidders as Bidder A, Bidder B and so on, and their offer documents are hidden, until procurement locks the quality scores."
        : "People who score quality criteria (marketing, media, brand and CRM) see the bidders as Bidder A, Bidder B and so on until procurement locks the quality scores. You see the names. A bidder that offers for a single country may still be recognised from its country."}
    </p>
  );
}
