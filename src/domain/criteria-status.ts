// D50: were the evaluation criteria fixed before the offers came in? Pure. Dates are ISO "YYYY-MM-DD"
// strings, which compare correctly as strings.

export type CriteriaStatus =
  | { kind: "no_offers"; fixedOn: string }
  | { kind: "before_offers"; fixedOn: string; firstReceivedOn: string }
  | { kind: "changed_after_offers"; fixedOn: string; firstReceivedOn: string };

/**
 * `fixedOn` is the latest criterion date; "before_offers" only when it is strictly before the earliest
 * offer received. The same day counts as changed after (conservative). Null when there are no criteria.
 */
export function criteriaFixedStatus(fixedOn: string[], receivedOn: string[]): CriteriaStatus | null {
  if (fixedOn.length === 0) return null;
  const latestFixed = fixedOn.reduce((a, b) => (b > a ? b : a));
  if (receivedOn.length === 0) return { kind: "no_offers", fixedOn: latestFixed };
  const firstReceivedOn = receivedOn.reduce((a, b) => (b < a ? b : a));
  return latestFixed < firstReceivedOn
    ? { kind: "before_offers", fixedOn: latestFixed, firstReceivedOn }
    : { kind: "changed_after_offers", fixedOn: latestFixed, firstReceivedOn };
}
