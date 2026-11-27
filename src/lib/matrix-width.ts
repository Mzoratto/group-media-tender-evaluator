// Offer-by-offer tables (offers, scoring, workspace): a row-label column plus about 220 px per agency, so each column
// stays readable and the table scrolls sideways inside its card on narrow screens. Literal class names so Tailwind
// sees them.
const MIN_WIDTH = ["", "min-w-[380px]", "min-w-[600px]", "min-w-[820px]", "min-w-[1040px]", "min-w-[1260px]", "min-w-[1480px]"] as const;

export function matrixMinWidth(offerCount: number): string {
  return MIN_WIDTH[Math.max(0, Math.min(offerCount, MIN_WIDTH.length - 1))];
}
