// The standard evaluation criteria (slice 05): the seeded tenders use them, and the new-tender form (slice 08)
// starts from them. Weights sum to 100; exactly one price criterion, scored by formula.

export const STANDARD_CRITERIA = [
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

export type CriterionKey = (typeof STANDARD_CRITERIA)[number]["key"];
