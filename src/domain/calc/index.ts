// Public surface of the pure maths module: no database, no LLM, no Next.js.
export {
  auctionSavings,
  auctionSavingsInEur,
  lowestPerRound,
  type AuctionBid,
  type AuctionSavings,
  type AuctionSavingsEur,
  type AuctionSavingsOptions,
} from "./auction";
export { compareToMedian, latestYearSample, median, quartiles, type MedianComparison, type Quartiles, type YearSample } from "./benchmark";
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
export {
  addDays,
  addMonths,
  DEADLINE_BUCKETS,
  deadlineBucket,
  daysBetween,
  formatCalendarDate,
  noticeDeadline,
  type DeadlineBucket,
} from "./dates";
export { toEur, type EurConversion } from "./fx";
export { Dec, dec, sum, ZERO } from "./money";
export {
  cheapestFullCoverage,
  fxFor,
  offerCosts,
  type FxTable,
  type GroupFee,
  type OfferCostInput,
  type OfferCosts,
  type OfferTotal,
} from "./tender";
export {
  awardScenarios,
  bestMixSaving,
  type BestMixSaving,
  type ScenarioCountry,
  type ScenarioOffer,
  type ScenarioResult,
} from "./scenarios";
export { compareBestToNext, compareScores, type BestComparison, type RankedOption, type ScoreComparison } from "./near-tie";
export { aggregateScores, commercialScore, priceScores, scenarioScore, weightedScore, type Aggregate, type PriceScore } from "./scoring";
export {
  optionScoreComponents,
  pointsForCostGap,
  priceWeightSensitivity,
  scoreAtPriceWeight,
  type ScoreComponents,
  type Sensitivity,
} from "./sensitivity";
export * from "./types";
