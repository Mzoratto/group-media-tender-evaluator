import { seedUuid } from "../ids";
import { offerId } from "./offers";
import { SEED_USERS } from "./users";

// Evaluation criteria and the seeded scores (slice 05). Fictional judgements with short reasons.
// Petra scores Commercial terms; Tomasz, Ivana and Ana score the quality criteria. Ana has not yet
// scored Tessaride on Strategy: a saved suggestion waits for her there.

export const CRITERIA = [
  {
    key: "price",
    name: "Price",
    kind: "commercial",
    method: "price_formula",
    weight: 40,
    description: "Annual cost per country on the expected scenario: 5 × lowest complete total ÷ this offer's total.",
  },
  {
    key: "commercial_terms",
    name: "Commercial terms",
    kind: "commercial",
    method: "hand_scored",
    weight: 10,
    description: "Payment terms, notice period, audit rights, rebate treatment and renewal, against the requested terms.",
  },
  {
    key: "strategy",
    name: "Strategic & media approach",
    kind: "quality",
    method: "hand_scored",
    weight: 20,
    description: "Planning logic, channel mix and how one brand campaign is run across the markets covered.",
  },
  {
    key: "team",
    name: "Team & local market expertise",
    kind: "quality",
    method: "hand_scored",
    weight: 15,
    description: "Seniority, local presence and continuity of the team in each country covered.",
  },
  {
    key: "data",
    name: "Data, tools & reporting",
    kind: "quality",
    method: "hand_scored",
    weight: 15,
    description: "Measurement, dashboards, access to campaign data and reporting cadence.",
  },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];

export const criterionId = (tenderId: string, key: CriterionKey): string => seedUuid(`criterion:${tenderId}:${key}`);

type Agency = "ombrevale" | "tessaride" | "wrzosmark" | "oltenvia";
type Scorer = "petra" | "tomasz" | "ivana" | "ana";

const S: [Agency, CriterionKey, Scorer, number, string][] = [
  ["ombrevale", "commercial_terms", "petra", 2, "Keeps all volume rebates (clause 7.4) and renews automatically; payment terms match our request."],
  ["tessaride", "commercial_terms", "petra", 3, "Passes 1% back and grants audit rights, but asks 120 days' notice and says nothing on payment terms."],
  ["wrzosmark", "commercial_terms", "petra", 3, "Simple fixed fee and no rebates; audit rights and ownership of work still to be agreed."],
  ["oltenvia", "commercial_terms", "petra", 4, "Clean terms and audit rights; only 30-day payment, half of what we request."],

  ["ombrevale", "strategy", "tomasz", 4, "Clear group plan with market leads; good TV and programmatic thinking."],
  ["ombrevale", "strategy", "ivana", 4, "Brand consistency across markets is well argued."],
  ["ombrevale", "strategy", "ana", 5, "Strongest group-wide approach of the four; fits the campaign brief best."],
  ["tessaride", "strategy", "tomasz", 4, "Hub with local buyers works for seven markets; channel mix per market is thin."],
  ["tessaride", "strategy", "ivana", 4, "Good central planning, CRM link only mentioned in passing."],
  ["wrzosmark", "strategy", "tomasz", 3, "Solid local plan for Poland, little on how it joins the group campaign."],
  ["wrzosmark", "strategy", "ivana", 4, "Good feel for Polish audiences and seasonal peaks."],
  ["wrzosmark", "strategy", "ana", 3, "Local only; we would need to coordinate the brand line ourselves."],
  ["oltenvia", "strategy", "tomasz", 3, "Standard local plan for Romania."],
  ["oltenvia", "strategy", "ivana", 3, "Reasonable, nothing that stands out."],
  ["oltenvia", "strategy", "ana", 4, "Sensible Romanian plan with a clear out-of-home angle."],

  ["ombrevale", "team", "tomasz", 4, "Senior group lead in Prague; market leads cover the large markets."],
  ["ombrevale", "team", "ivana", 3, "Smaller markets (ME, LT) served from far away."],
  ["ombrevale", "team", "ana", 4, "Experienced team, familiar with multi-market work."],
  ["tessaride", "team", "tomasz", 4, "Buyers in every market is a real plus."],
  ["tessaride", "team", "ivana", 5, "Local buyers and one strategy lead: easiest to work with."],
  ["tessaride", "team", "ana", 4, "Good local presence; strategy lead in Bratislava."],
  ["wrzosmark", "team", "tomasz", 4, "Strong Warsaw planning and buying team."],
  ["wrzosmark", "team", "ivana", 4, "Knows the Polish market well."],
  ["wrzosmark", "team", "ana", 3, "Small team; continuity risk if one person leaves."],
  ["oltenvia", "team", "tomasz", 5, "Excellent Bucharest buyers, best local team we saw."],
  ["oltenvia", "team", "ivana", 3, "Only three people named; thin for a full year."],
  ["oltenvia", "team", "ana", 4, "Good client lead with relevant experience."],

  ["ombrevale", "data", "tomasz", 5, "Shared programmatic desk and data belong to the client."],
  ["ombrevale", "data", "ivana", 4, "Good dashboards; CRM data hand-over still vague."],
  ["ombrevale", "data", "ana", 4, "Reporting cadence fits our monthly reviews."],
  ["tessaride", "data", "tomasz", 3, "One central analyst for seven markets is not enough."],
  ["tessaride", "data", "ivana", 4, "Data ownership clear, reporting basic."],
  ["tessaride", "data", "ana", 3, "Reporting described only in general terms."],
  ["wrzosmark", "data", "tomasz", 2, "No reporting tools described; ownership of data unclear."],
  ["wrzosmark", "data", "ivana", 3, "Spreadsheet reports only."],
  ["wrzosmark", "data", "ana", 3, "Would need our own measurement setup."],
  ["oltenvia", "data", "tomasz", 3, "Basic reporting; campaign data shared with the agency."],
  ["oltenvia", "data", "ivana", 2, "Data shared with the agency is a concern for CRM."],
  ["oltenvia", "data", "ana", 3, "Adequate for one market."],
];

const userId = (key: Scorer): string => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`Seed user ${key} missing`);
  return u.id;
};

export function seedScores(tenderId: string, now: Date) {
  return S.map(([agency, criterion, scorer, score, comment]) => {
    const oid = offerId(agency);
    return {
      id: seedUuid(`score:${oid}:${criterion}:${scorer}`),
      tenderId,
      offerId: oid,
      criterionId: criterionId(tenderId, criterion),
      scorerId: userId(scorer),
      score,
      comment,
      suggestionId: null,
      createdAt: new Date(now.getTime() - 2 * 86_400_000),
      updatedAt: new Date(now.getTime() - 2 * 86_400_000),
    };
  });
}
