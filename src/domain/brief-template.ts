import { CHANNEL_LABELS, CHANNELS, dec, formatMoney, formatPct } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { CATEGORY_LABELS } from "@/domain/labels";
import { COUNTRY_FIELD_ORDER, FIELD_LABELS, GROUP_FIELD_ORDER } from "@/domain/offer-fields";
import type { CriterionInput, TenderInput, TenderType } from "@/domain/tender-input";

// The draft brief (D9): a fixed template filled from the tender's setup, no LLM. The buyer edits the draft before
// sending it. The required offer structure mirrors the extraction fields, so offers come back comparable.

export type BriefInput = Pick<
  TenderInput,
  "reference" | "title" | "category" | "contractMonths" | "requestedPaymentDays" | "maxNoticeDays" | "auditRightsRequired" | "countries"
> & { criteria: Pick<CriterionInput, "name" | "description" | "kind" | "method" | "weight">[] };

const KIND: Record<TenderType, { heading: string; purpose: string }> = {
  rfq: {
    heading: "Request for quotation",
    purpose: "We ask for a priced quotation to plan and buy the media plan below. The plan is fixed; we compare prices and terms on it.",
  },
  rfp: {
    heading: "Request for proposal",
    purpose: "We ask for a written proposal: how you would plan and buy the media plan below, who would do it, and at what price and terms.",
  },
  pitch_brief: {
    heading: "Agency pitch brief",
    purpose: "We invite you to pitch for the account: present your approach to the brief below, then send a written offer in the structure we ask for.",
  },
};

/** The part of the brief that differs by kind. */
function kindSection(kind: TenderType): string[] {
  switch (kind) {
    case "rfq":
      return [
        "## Quotation",
        "",
        "- Quote your remuneration for each country (commission on media cost, an annual fee or a monthly retainer) and a CPM for each channel in the plan.",
        "- Quote in the country's currency. Prices must hold for the contract length unless you state otherwise.",
        "- A short description of the service is enough; we do not ask for a strategy for this request.",
      ];
    case "rfp":
      return [
        "## Proposal",
        "",
        "- Your approach: planning logic, channel mix and how one campaign is run across the countries in scope.",
        "- Your team: named roles, seniority, where they sit, and how continuity is kept.",
        "- Data, tools and reporting: what we see, how often, and who owns access to campaign data.",
        "- Prices and terms in the structure below.",
      ];
    case "pitch_brief":
      return [
        "## The pitch",
        "",
        "- The challenge: run one brand campaign across the countries in scope with a consistent message and local buying.",
        "- Present in 45 minutes, followed by 30 minutes of questions: your strategic approach, a sample plan for one country of your choice, and the team who would work on the account.",
        "- After the pitch, send a written offer in the structure below; only the written offer is scored on price and terms.",
      ];
  }
}

const criterionRow = (c: BriefInput["criteria"][number]): string =>
  `| ${c.name} | ${c.kind === "commercial" ? "Commercial" : "Quality"} | ${c.method === "price_formula" ? "Price formula: 5 × lowest complete total ÷ your total" : "Scored 1 to 5 by named evaluators"} | ${c.weight}% |`;

export function renderBrief(t: BriefInput, kind: TenderType): string {
  const k = KIND[kind];
  const splitHeader = CHANNELS.map((ch) => CHANNEL_LABELS[ch]).join(" | ");
  return [
    `# ${k.heading}: ${t.title}`,
    "",
    `Reference ${t.reference} · ${CATEGORY_LABELS[t.category] ?? t.category} · Demo with fictional data: every company, figure and person in it is fictional.`,
    "",
    "## Purpose",
    "",
    k.purpose,
    "",
    "## Scope",
    "",
    `- Countries: ${t.countries.map((c) => countryName(c.code)).join(", ")}.`,
    `- Contract length: ${t.contractMonths} months.`,
    `- Category: ${CATEGORY_LABELS[t.category] ?? t.category}.`,
    "",
    "## Media plan by country",
    "",
    "Annual net media budget in local currency, and its split by channel.",
    "",
    `| Country | Currency | Annual net media budget | ${splitHeader} |`,
    `|---|---|---|${CHANNELS.map(() => "---").join("|")}|`,
    ...t.countries.map(
      (c) =>
        `| ${countryName(c.code)} | ${c.currency} | ${formatMoney(dec(c.budget), c.currency)} | ${CHANNELS.map((ch) => formatPct(dec(c.split[ch]), 0)).join(" | ")} |`,
    ),
    "",
    "## Requested terms",
    "",
    `- Payment terms: ${t.requestedPaymentDays} days from the invoice date.`,
    `- Notice period: at most ${t.maxNoticeDays} days.`,
    `- Audit rights: ${t.auditRightsRequired ? "required: the client may audit agency records and media invoices." : "not required."}`,
    "- Rebates and incentives from media owners: state who keeps them, and what is passed back to the client.",
    "- Ownership of creative work and campaign data: state who owns each.",
    "- Renewal: state whether the contract renews automatically.",
    "",
    ...kindSection(kind),
    "",
    "## Evaluation",
    "",
    "Offers are scored against these criteria, fixed before offers are opened.",
    "",
    "| Criterion | Kind | How it is scored | Weight |",
    "|---|---|---|---|",
    ...t.criteria.map(criterionRow),
    "",
    "## Required offer structure",
    "",
    "So that offers can be compared, state each item below. If you do not offer something, say so.",
    "",
    "Once for the whole offer:",
    "",
    ...GROUP_FIELD_ORDER.map((key) => `- ${FIELD_LABELS[key] ?? key}`),
    "",
    `For each country in scope (${t.countries.map((c) => c.code).join(", ")}), in its currency:`,
    "",
    ...COUNTRY_FIELD_ORDER.map((key) => `- ${FIELD_LABELS[key] ?? key}`),
    "",
    "## Submission",
    "",
    "- One document per agency: PDF, Word (DOCX) or Excel (XLSX).",
    "- Quote every price in the country's currency and say whether it is net of rebates.",
    "- Send it to the procurement contact named in the cover email, by the date given there.",
    "",
  ].join("\n");
}
