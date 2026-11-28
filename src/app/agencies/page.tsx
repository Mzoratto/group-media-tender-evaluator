import Link from "next/link";
import { connection } from "next/server";
import { getBlindersByTender } from "@/db/queries/blinding";
import { getOfferComparison } from "@/db/queries/offers";
import { getScoring } from "@/db/queries/scoring";
import { getCostInputs, listTenders } from "@/db/queries/tenders";
import { dec, formatMoney, formatScore, offerCosts, scenarioFactor } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { offerHeadline } from "@/domain/offer-summary";

type Bid = {
  tenderId: string;
  tenderTitle: string;
  offerId: string;
  headline: string;
  countries: string[];
  totalEur: string | null;
  incomplete: string | null;
  score: string | null;
};
type AgencyCard = { name: string; scope: "group" | "local"; homeCountry: string | null; bids: Bid[] };

/**
 * Agencies (D48): every agency that bid in a tender that counts (sample tenders never do, D22), with what it quoted,
 * what that costs on the expected scenario, and its weighted score. Each figure links to where it comes from.
 */
export default async function AgenciesPage() {
  await connection();
  const [listed, blinders] = await Promise.all([listTenders(), getBlindersByTender()]);
  // Blind scoring (DS3): a viewer who sees a tender blind must not learn which agencies bid on it, so its bids are left
  // out of every agency card and the tender is listed below instead; an agency whose only bids are hidden does not appear.
  const counted = listed.filter((t) => !t.isSample);
  const hidden = counted.filter((t) => blinders.has(t.id));
  const tenders = counted.filter((t) => !blinders.has(t.id));
  const perTender = await Promise.all(
    tenders.map(async (t) => {
      const [inputs, scoring, summaries] = await Promise.all([getCostInputs(t.id), getScoring(t.id), getOfferComparison(t.id)]);
      return { tender: t, inputs, scoring, summaries };
    }),
  );

  const expected = scenarioFactor(dec("0"));
  const agencies = new Map<string, AgencyCard>();
  for (const { tender, inputs, scoring, summaries } of perTender) {
    if (!inputs) continue;
    for (const offer of inputs.offers) {
      const costs = offerCosts(inputs.plans, inputs.fx, offer.input, expected);
      const summary = summaries.find((s) => s.offerId === offer.offerId);
      const overall = scoring?.offers.find((o) => o.offerId === offer.offerId)?.overall;
      const card = agencies.get(offer.agencyName) ?? { name: offer.agencyName, scope: offer.agencyScope, homeCountry: offer.homeCountry, bids: [] };
      card.bids.push({
        tenderId: tender.id,
        tenderTitle: tender.title,
        offerId: offer.offerId,
        headline: summary ? offerHeadline(summary.fields, summary.countries) : "Not stated",
        countries: offer.input.countries,
        totalEur: costs.group.totalEur ? formatMoney(costs.group.totalEur, "EUR") : null,
        incomplete: costs.group.totalEur ? null : `Incomplete (${costs.group.completeCount}/${costs.group.countryCount} countries)`,
        score: overall ? `${formatScore(overall)} / 100` : null,
      });
      agencies.set(offer.agencyName, card);
    }
  }
  const cards = [...agencies.values()].sort((a, b) => (a.scope === b.scope ? a.name.localeCompare(b.name) : a.scope === "group" ? -1 : 1));

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-black tracking-tight">Agencies</h1>
        <p className="max-w-3xl text-sm text-muted">
          Every agency that sent an offer to a tender that counts (sample tenders never do): its quoted pricing, the annual cost on the expected
          scenario over the countries it covers, and its weighted score. Each figure opens the page it comes from.
        </p>
      </div>
      {hidden.length > 0 && (
        <section aria-labelledby="hidden-heading" className="card p-5 text-sm">
          <h2 id="hidden-heading" className="font-bold">
            Hidden during blind scoring
          </h2>
          <p className="mt-1 text-muted">The offers to these tenders are left out of the agency cards until procurement locks the scores.</p>
          <ul className="mt-2 list-disc pl-5">
            {hidden.map((t) => (
              <li key={t.id}>
                <Link href={`/tenders/${t.id}`} className="underline">
                  {t.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {cards.length === 0 ? (
        <p className="card border-dashed p-6 text-sm text-muted">No offers received yet.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {cards.map((a) => (
            <li key={a.name} className="card flex flex-col p-5">
              <h2 className="text-lg font-black tracking-tight">{a.name}</h2>
              <p className="mt-1">
                <span className={`pill ${a.scope === "group" ? "pill-dark" : "pill-ask"}`}>
                  {a.scope === "group" ? "Group-wide network" : `Local agency · ${countryName(a.homeCountry ?? "")}`}
                </span>
              </p>
              {a.bids.map((b) => (
                <section key={b.offerId} aria-label={`${a.name} in ${b.tenderTitle}`} className="mt-4 rounded-control bg-subtle p-4">
                  <p className="label-caps text-muted">
                    <Link href={`/tenders/${b.tenderId}`} className="underline">
                      {b.tenderTitle}
                    </Link>
                  </p>
                  <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                    <div className="sm:col-span-3">
                      <dt className="label-caps text-muted">Quoted pricing</dt>
                      <dd className="mt-0.5 font-bold">
                        <Link href={`/tenders/${b.tenderId}/offers/${b.offerId}`} className="underline">
                          {b.headline}
                        </Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="label-caps text-muted">Countries</dt>
                      <dd className="mt-0.5">{b.countries.join(", ")}</dd>
                    </div>
                    <div>
                      <dt className="label-caps text-muted">Expected annual cost (EUR)</dt>
                      <dd className="mt-0.5 font-extrabold tabular-nums">
                        <Link href={`/tenders/${b.tenderId}/costs`} className="underline">
                          {b.totalEur ?? b.incomplete}
                        </Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="label-caps text-muted">Weighted score</dt>
                      <dd className="mt-0.5 font-extrabold tabular-nums">
                        <Link href={`/tenders/${b.tenderId}/scoring`} className="underline">
                          {b.score ?? "Incomplete"}
                        </Link>
                      </dd>
                    </div>
                  </dl>
                </section>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
