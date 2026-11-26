// Public surface of the pure maths module: no database, no LLM, no Next.js.
export { latestYearSample, median, type YearSample } from "./benchmark";
export {
  CHANNEL_LABELS,
  commissionAmount,
  countryCost,
  feeAmount,
  groupCost,
  referenceImpressions,
  referencePlan,
  scenarioFactor,
} from "./costs";
export { formatCount, formatDecimal, formatMoney, formatPct, formatRate, formatScore } from "./format";
export { toEur, type EurConversion } from "./fx";
export { Dec, dec, sum, ZERO } from "./money";
export { fxFor, offerCosts, type FxTable, type GroupFee, type OfferCostInput, type OfferCosts } from "./tender";
export * from "./types";
