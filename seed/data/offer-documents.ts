import { CHANNELS, dec, formatDecimal } from "@/domain/calc";
import { countryCurrency, countryName, type CountryCode } from "@/domain/countries";
import type { FieldValues } from "@/domain/offer-fields";
import { quotedCpm, SEED_AGENCIES } from "./offers";

// The four fictional offer documents and what a careful reader extracts from them. Every quote below is
// a substring of the document text it sits in, so `npm run offers:generate` can render the documents and
// write the hand-prepared extractions (seed/extractions/hand-prepared/) from this one file.
// Documents are ASCII-only: the PDFs use the standard Helvetica font.

export type DocSpec =
  | { format: "pdf"; pages: string[][] }
  | { format: "docx"; paragraphs: string[] }
  | { format: "xlsx"; sheets: { name: string; cells: [string, string][] }[] };

/** One extracted field: value null means "not stated" (and then quote is null too). */
export type FieldSpec = { key: string; countryCode: CountryCode | null; value: unknown; quote: string | null };

export type OfferDocumentSpec = { agencyKey: string; fileName: string; doc: DocSpec; fields: FieldSpec[] };

const agency = (key: string) => {
  const a = SEED_AGENCIES.find((x) => x.key === key);
  if (!a) throw new Error(`Unknown agency ${key}`);
  return a;
};

const money = (amount: string): string => formatDecimal(dec(amount), 0);

function cpmLine(agencyKey: string, country: CountryCode): string {
  const a = agency(agencyKey);
  const v = (ch: (typeof CHANNELS)[number]) => quotedCpm(a, country, ch);
  return `${countryName(country)} CPM (${countryCurrency(country)}): TV ${v("tv")}; online video ${v("online_video")}; display ${v("display")}; paid social ${v("paid_social")}; out-of-home ${v("ooh")}.`;
}

function cpmFields(agencyKey: string, country: CountryCode, quote: string): FieldSpec[] {
  const a = agency(agencyKey);
  return CHANNELS.map((ch) => ({
    key: `cpm.${ch}`,
    countryCode: country,
    value: { amount: quotedCpm(a, country, ch), currency: countryCurrency(country) } satisfies FieldValues["cpm"],
    quote,
  }));
}

/** Rebates, terms, ownership, rate card, team: stated once per offer (group level). */
function groupFields(fields: Record<string, { value: unknown; quote: string | null }>): FieldSpec[] {
  return Object.entries(fields).map(([key, f]) => ({ key, countryCode: null, value: f.value, quote: f.quote }));
}

// ---------------------------------------------------------------- Ombrevale Media Network (PDF)

function ombrevale(): OfferDocumentSpec {
  const a = agency("ombrevale");
  const commissionLine = (c: CountryCode): string => {
    const rem = a.remuneration(c).value as FieldValues["commission"];
    return `${countryName(c)} (${countryCurrency(c)}): 4.5% on annual net media cost up to ${money(rem.tiers[0].upTo ?? "0")} ${countryCurrency(c)}, 3.0% on media cost above that amount.`;
  };
  const t = {
    pricing: "Our remuneration is a commission on net media cost in each market.",
    payment: "Invoices are payable within 60 days of the invoice date.",
    term: "The agreement runs for 24 months and renews automatically for further periods of 12 months unless either party gives 90 days' written notice.",
    audit: "The client may audit media invoices and agency records once a year.",
    ip: "All creative work and campaign data produced under this agreement belong to the client.",
    rates: "Account director: 1,100 EUR per day; media planner: 650 EUR per day; programmatic specialist: 700 EUR per day.",
    team: "Proposed team: a group account director in Prague, market leads in Warsaw and Bucharest, and a shared programmatic desk.",
    assumptions: "Assumptions: prices assume the reference plan volumes and current media owner rate cards.",
    exclusions: "Exclusions: creative production, research and ad serving fees are not included.",
    rebate:
      "7.4 Volume-related incentives received from media owners are retained by the Agency as remuneration for its trading services and are not passed on to the Client.",
  };
  return {
    agencyKey: a.key,
    fileName: "ombrevale-media-network.pdf",
    doc: {
      format: "pdf",
      pages: [
        [
          "Ombrevale Media Network",
          "Proposal for group media buying services in seven markets",
          "1. Scope",
          "Ombrevale Media Network proposes to act as media buying agency in Czech Republic, Slovakia, Poland, Romania, Croatia, Montenegro and Lithuania.",
          "2. Remuneration",
          t.pricing,
          "Commission is charged per market in marginal bands: each rate applies only to the media cost within its band.",
          ...a.countries.map(commissionLine),
        ],
        ["3. Quoted CPMs per market", ...a.countries.map((c) => cpmLine(a.key, c))],
        [
          "4. Commercial terms",
          t.payment,
          t.term,
          t.audit,
          "5. Ownership",
          t.ip,
          "6. Rate card and team",
          t.rates,
          t.team,
          t.assumptions,
          t.exclusions,
        ],
        [
          "7. Trading framework",
          "7.1 The Agency buys media as agent for the Client and in the Client's name.",
          "7.2 Media owner invoices are passed through at net cost without mark-up.",
          "7.3 Make-goods and credits for under-delivery are credited to the Client.",
          t.rebate,
        ],
      ],
    },
    fields: [
      { key: "pricing_model", countryCode: null, value: a.pricingModel, quote: t.pricing },
      ...a.countries.flatMap((c): FieldSpec[] => [
        { key: "commission", countryCode: c, value: a.remuneration(c).value, quote: commissionLine(c) },
        ...cpmFields(a.key, c, cpmLine(a.key, c)),
      ]),
      ...groupFields({
        rebate_pass_back: { value: a.rebate, quote: t.rebate },
        payment_days: { value: 60, quote: t.payment },
        termination: { value: { noticeDays: 90, autoRenewal: true, autoRenewalTermMonths: 12 }, quote: t.term },
        audit_rights: { value: true, quote: t.audit },
        ip_ownership: { value: { creative: "client", data: "client" }, quote: t.ip },
        rate_card: {
          value: [
            { role: "Account director", dayRate: "1100", currency: "EUR" },
            { role: "Media planner", dayRate: "650", currency: "EUR" },
            { role: "Programmatic specialist", dayRate: "700", currency: "EUR" },
          ],
          quote: t.rates,
        },
        proposed_team: {
          value: ["Group account director in Prague", "Market leads in Warsaw and Bucharest", "Shared programmatic desk"],
          quote: t.team,
        },
        assumptions: { value: ["Prices assume the reference plan volumes and current media owner rate cards"], quote: t.assumptions },
        exclusions: { value: ["Creative production", "Research", "Ad serving fees"], quote: t.exclusions },
      }),
    ],
  };
}

// ---------------------------------------------------------------- Tessaride Collective (DOCX)

function tessaride(): OfferDocumentSpec {
  const a = agency("tessaride");
  const retainerLine = (c: CountryCode): string => {
    const rem = a.remuneration(c).value as FieldValues["retainer_monthly"];
    return `${countryName(c)}: monthly retainer of ${money(rem.amount)} ${rem.currency}.`;
  };
  const t = {
    pricing: "We work on a fixed monthly retainer per market, independent of media volume.",
    rebate: "Tessaride passes back to the client 1% of net media cost as a volume rebate, credited quarterly.",
    term: "Either party may end the agreement with 120 days' written notice; the agreement does not renew automatically.",
    audit: "The client has full audit rights over media invoices and rebate statements.",
    ip: "Creative work and data created for the client are owned by the client.",
    rates: "Strategy lead: 1,200 EUR per day; media buyer: 600 EUR per day; data analyst: 750 EUR per day.",
    team: "Our team: a group strategy lead in Bratislava, buyers in each market and a central data analyst.",
    assumptions: "Assumptions: retainers cover planning and buying for the volumes in the brief.",
    exclusions: "Exclusions: creative production, out-of-home production and travel are invoiced separately.",
  };
  return {
    agencyKey: a.key,
    fileName: "tessaride-collective.docx",
    doc: {
      format: "docx",
      paragraphs: [
        "Tessaride Collective",
        "Response to the request for proposal: group media buying",
        "Approach",
        "Tessaride Collective will plan and buy media in all seven markets from one group hub with local buyers.",
        "Remuneration",
        t.pricing,
        ...a.countries.map(retainerLine),
        "Quoted CPMs",
        ...a.countries.map((c) => cpmLine(a.key, c)),
        "Rebates",
        t.rebate,
        "Term",
        t.term,
        "Audit and ownership",
        t.audit,
        t.ip,
        "Rate card and team",
        t.rates,
        t.team,
        t.assumptions,
        t.exclusions,
      ],
    },
    fields: [
      { key: "pricing_model", countryCode: null, value: a.pricingModel, quote: t.pricing },
      ...a.countries.flatMap((c): FieldSpec[] => [
        { key: "retainer_monthly", countryCode: c, value: a.remuneration(c).value, quote: retainerLine(c) },
        ...cpmFields(a.key, c, cpmLine(a.key, c)),
      ]),
      ...groupFields({
        rebate_pass_back: { value: a.rebate, quote: t.rebate },
        // The offer says nothing about payment terms.
        payment_days: { value: null, quote: null },
        termination: { value: { noticeDays: 120, autoRenewal: false, autoRenewalTermMonths: null }, quote: t.term },
        audit_rights: { value: true, quote: t.audit },
        ip_ownership: { value: { creative: "client", data: "client" }, quote: t.ip },
        rate_card: {
          value: [
            { role: "Strategy lead", dayRate: "1200", currency: "EUR" },
            { role: "Media buyer", dayRate: "600", currency: "EUR" },
            { role: "Data analyst", dayRate: "750", currency: "EUR" },
          ],
          quote: t.rates,
        },
        proposed_team: {
          value: ["Group strategy lead in Bratislava", "Buyers in each market", "Central data analyst"],
          quote: t.team,
        },
        assumptions: { value: ["Retainers cover planning and buying for the volumes in the brief"], quote: t.assumptions },
        exclusions: { value: ["Creative production", "Out-of-home production", "Travel"], quote: t.exclusions },
      }),
    ],
  };
}

// ---------------------------------------------------------------- Wrzosmark Media (XLSX, Poland only)

function wrzosmark(): OfferDocumentSpec {
  const a = agency("wrzosmark");
  const pl: CountryCode = "PL";
  const fee = a.remuneration(pl).value as FieldValues["fixed_fee_annual"];
  const cpm = (ch: (typeof CHANNELS)[number]) => quotedCpm(a, pl, ch);
  const t = {
    pricing: "Fixed annual fee, independent of media volume",
    fee: `${money(fee.amount)} PLN per year`,
    rebate: "We do not receive volume rebates from media owners.",
    payment: "60 days from the invoice date",
    term: "90 days' notice; no automatic renewal",
    ip: "To be agreed separately with the client",
    rates: "Media planner: 2,600 PLN per day; media buyer: 2,200 PLN per day",
    team: "Planner and buyer team based in Warsaw",
    assumptions: "Prices assume the reference plan volumes for Poland",
    exclusions: "Creative production and research are not included",
  };
  const channelRows: [string, (typeof CHANNELS)[number], string][] = [
    ["A5", "tv", "TV"],
    ["A6", "online_video", "Online video"],
    ["A7", "display", "Display"],
    ["A8", "paid_social", "Paid social"],
    ["A9", "ooh", "Out-of-home"],
  ];
  return {
    agencyKey: a.key,
    fileName: "wrzosmark-media.xlsx",
    doc: {
      format: "xlsx",
      sheets: [
        {
          name: "Offer",
          cells: [
            ["A1", "Wrzosmark Media - offer for media buying in Poland"],
            ["A3", "Scope"],
            ["B3", "Media planning and buying in Poland only"],
          ],
        },
        {
          name: "Pricing",
          cells: [
            ["A1", "Pricing model"],
            ["B1", t.pricing],
            ["A2", "Annual fee"],
            ["B2", t.fee],
            ["A4", "Channel"],
            ["B4", "CPM (PLN)"],
            ...channelRows.flatMap(([cell, ch, label]): [string, string][] => [
              [cell, label],
              [`B${cell.slice(1)}`, cpm(ch)],
            ]),
            ["A11", "Volume rebates"],
            ["B11", t.rebate],
          ],
        },
        {
          name: "Terms",
          cells: [
            ["A1", "Payment terms"],
            ["B1", t.payment],
            ["A2", "Notice period"],
            ["B2", t.term],
            ["A3", "Ownership of creative work and data"],
            ["B3", t.ip],
            ["A5", "Rate card"],
            ["B5", t.rates],
            ["A6", "Team"],
            ["B6", t.team],
            ["A7", "Assumptions"],
            ["B7", t.assumptions],
            ["A8", "Exclusions"],
            ["B8", t.exclusions],
          ],
        },
      ],
    },
    fields: [
      { key: "pricing_model", countryCode: null, value: a.pricingModel, quote: t.pricing },
      { key: "fixed_fee_annual", countryCode: pl, value: fee, quote: t.fee },
      ...channelRows.map(([, ch]): FieldSpec => ({
        key: `cpm.${ch}`,
        countryCode: pl,
        value: { amount: cpm(ch), currency: "PLN" },
        quote: cpm(ch),
      })),
      ...groupFields({
        rebate_pass_back: { value: a.rebate, quote: t.rebate },
        payment_days: { value: 60, quote: t.payment },
        termination: { value: { noticeDays: 90, autoRenewal: false, autoRenewalTermMonths: null }, quote: t.term },
        // Nothing in the offer about audit rights.
        audit_rights: { value: null, quote: null },
        ip_ownership: { value: { creative: "unclear", data: "unclear" }, quote: t.ip },
        rate_card: {
          value: [
            { role: "Media planner", dayRate: "2600", currency: "PLN" },
            { role: "Media buyer", dayRate: "2200", currency: "PLN" },
          ],
          quote: t.rates,
        },
        proposed_team: { value: ["Planner and buyer team based in Warsaw"], quote: t.team },
        assumptions: { value: ["Prices assume the reference plan volumes for Poland"], quote: t.assumptions },
        exclusions: { value: ["Creative production", "Research"], quote: t.exclusions },
      }),
    ],
  };
}

// ---------------------------------------------------------------- Oltenvia Media (PDF, Romania only)

function oltenvia(): OfferDocumentSpec {
  const a = agency("oltenvia");
  const ro: CountryCode = "RO";
  const fee = a.remuneration(ro).value as FieldValues["fixed_fee_annual"];
  const t = {
    pricing: "Oltenvia charges a fixed annual fee, independent of media volume.",
    fee: `Annual fixed fee for Romania: ${money(fee.amount)} RON.`,
    rebate: "Oltenvia does not receive volume rebates from media owners.",
    payment: "Invoices are due within 30 days of the invoice date.",
    term: "Notice period: 60 days; the contract does not renew automatically.",
    audit: "The client may audit agency records and media invoices.",
    ip: "Creative work belongs to the client; campaign data is shared between the client and the agency.",
    rates: "Media planner: 3,000 RON per day; media buyer: 2,500 RON per day.",
    team: "Team: a client lead and two buyers in Bucharest.",
    assumptions: "Assumptions: prices assume the reference plan volumes for Romania.",
    exclusions: "Exclusions: creative production and research.",
  };
  return {
    agencyKey: a.key,
    fileName: "oltenvia-media.pdf",
    doc: {
      format: "pdf",
      pages: [
        [
          "Oltenvia Media",
          "Offer for media buying in Romania",
          "Pricing",
          t.pricing,
          t.fee,
          cpmLine(a.key, ro),
          t.rebate,
        ],
        ["Terms", t.payment, t.term, t.audit, t.ip, "Rate card and team", t.rates, t.team, t.assumptions, t.exclusions],
      ],
    },
    fields: [
      { key: "pricing_model", countryCode: null, value: a.pricingModel, quote: t.pricing },
      { key: "fixed_fee_annual", countryCode: ro, value: fee, quote: t.fee },
      ...cpmFields(a.key, ro, cpmLine(a.key, ro)),
      ...groupFields({
        rebate_pass_back: { value: a.rebate, quote: t.rebate },
        payment_days: { value: 30, quote: t.payment },
        termination: { value: { noticeDays: 60, autoRenewal: false, autoRenewalTermMonths: null }, quote: t.term },
        audit_rights: { value: true, quote: t.audit },
        ip_ownership: { value: { creative: "client", data: "shared" }, quote: t.ip },
        rate_card: {
          value: [
            { role: "Media planner", dayRate: "3000", currency: "RON" },
            { role: "Media buyer", dayRate: "2500", currency: "RON" },
          ],
          quote: t.rates,
        },
        proposed_team: { value: ["Client lead in Bucharest", "Two buyers in Bucharest"], quote: t.team },
        assumptions: { value: ["Prices assume the reference plan volumes for Romania"], quote: t.assumptions },
        exclusions: { value: ["Creative production", "Research"], quote: t.exclusions },
      }),
    ],
  };
}

export function offerDocumentSpecs(): OfferDocumentSpec[] {
  return [ombrevale(), tessaride(), wrzosmark(), oltenvia()];
}
