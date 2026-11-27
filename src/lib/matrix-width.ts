// Offer-by-offer tables (offers, scoring, workspace): a row-label column plus about 200 px per agency, so each column
// stays readable, four offers fit beside the sidebar at 1280 px, and the table scrolls sideways inside its card on
// narrower screens. Literal class names so Tailwind sees them.
const MIN_WIDTH = ["", "min-w-[360px]", "min-w-[560px]", "min-w-[760px]", "min-w-[960px]", "min-w-[1160px]", "min-w-[1360px]"] as const;

export function matrixMinWidth(offerCount: number): string {
  return MIN_WIDTH[Math.max(0, Math.min(offerCount, MIN_WIDTH.length - 1))];
}
