import { CountryNote, ScopeBlock } from "@/components/scope";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SourceQuote } from "@/components/field-status";
import { ScoreBadge } from "@/components/award-badges";
import { FlagBadge } from "@/components/flag-badge";
import { ScoreForm, SuggestScoreForm, SuggestionForm } from "@/components/score-forms";
import { ActionButton, UnlockScoresForm } from "@/components/blind-scoring-forms";
import { getBlinding, getScoresBeforeBlinding, type TenderBlinding } from "@/db/queries/blinding";
import { BLIND_QUALITY_REASON, blindBarsScore } from "@/domain/blinding";
import { ScoreToleranceForm } from "@/components/settings-forms";
import {
  compareAwardOptions,
  getScoring,
  optionIdOf,
  scoreOfScenario,
  type CountryScore,
  type HandCell,
  type OfferScoring,
  type ScoringCriterion,
} from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { awardScenarios, dec, formatCalendarDate, formatDecimal, formatMoney, formatScore } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { getCurrentUser } from "@/lib/current-user";
import { getLlmMode } from "@/lib/mode";
import { matrixMinWidth } from "@/lib/matrix-width";
import { getCountryView } from "@/lib/tender-country-view";
import { todayInPrague } from "@/lib/today";
import { scenarioOffers } from "@/lib/tender-costs";
import { changeBlindMode, lockQualityScores, saveScore, settleSuggestion, suggestScore, unlockQualityScores, updateScoreTolerance } from "./actions";

function Weighted({ w }: { w: CountryScore["weighted"] | { value: null; missing: string[] } }) {
  if (w.value) return <span className="text-base font-extrabold tabular-nums">{formatScore(w.value)}</span>;
  return <span className="pill pill-sentence pill-warn">Incomplete: missing {w.missing.join(", ")}</span>;
}

function PriceCell({ score }: { score: CountryScore }) {
  const p = score.price;
  if (!p.score || !p.totalEur || !p.lowestEur) return <span className="pill pill-sentence pill-warn">No complete total in this country</span>;
  return (
    <div className="space-y-1">
      <p className="text-base font-extrabold tabular-nums">{formatScore(p.score)}</p>
      <p className="text-xs text-muted">
        5 × lowest {formatMoney(p.lowestEur, "EUR")} ÷ this {formatMoney(p.totalEur, "EUR")}
      </p>
    </div>
  );
}

/** All countries: the price score per country (each is normalised within its country). */
function PricesByCountry({ offer }: { offer: OfferScoring }) {
  return (
    <ul className="space-y-0.5 text-sm tabular-nums">
      {offer.countries.map((c) => (
        <li key={c}>
          <abbr title={countryName(c)} className="no-underline">
            {c}
          </abbr>{" "}
          {offer.perCountry[c]?.price.score ? formatScore(offer.perCountry[c].price.score) : <span className="text-warn-fg">incomplete</span>}
        </li>
      ))}
    </ul>
  );
}

function HandScoreCell({
  cell,
  criterion,
  offer,
  tenderId,
  user,
  live,
  locked,
  blindBarred,
}: {
  cell: HandCell;
  criterion: ScoringCriterion;
  offer: OfferScoring;
  tenderId: string;
  user: { id: string; role: string };
  /** Live LLM mode: offers "Suggest score" where no suggestion is waiting (slice 09). */
  live: boolean;
  /** D54: locked scores take no change, so no form is offered. */
  locked: boolean;
  /** Blind mode on, scores open, a quality criterion, and this user sees the names: no score (owner, after PR #23). */
  blindBarred: boolean;
}) {
  const mine = cell.entries.find((e) => e.scorerId === user.id) ?? null;
  const s = cell.suggestion;
  const label = `${criterion.name} for ${offer.agencyName}`;
  return (
    <div className="space-y-2">
      {cell.aggregate ? (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-extrabold tabular-nums">{formatDecimal(cell.aggregate.mean, 2)}</span>
          <span className="text-xs text-muted">
            {cell.aggregate.n} {cell.aggregate.n === 1 ? "scorer" : "scorers"} · spread {cell.aggregate.spread}
          </span>
          {cell.aggregate.spread >= 2 && <span className="pill pill-warn">Scorers disagree</span>}
        </p>
      ) : (
        <p className="text-sm text-muted">Not scored yet</p>
      )}

      {s && (
        <div className={`space-y-1.5 rounded-control p-2 text-sm ${s.status === "pending" ? "border border-dashed border-input-line bg-card" : "border border-line bg-subtle"}`}>
          <p className={s.status === "pending" ? "pill pill-sentence pill-warn" : s.status === "accepted" ? "pill pill-sentence pill-ok" : "font-bold"}>
            {s.status === "pending" ? `Suggestion: ${s.suggestedScore} (does not count)` : `Suggestion ${s.suggestedScore} → ${s.status === "accepted" ? "accepted" : "changed to"} ${s.finalScore} by ${s.resolvedByName}`}
          </p>
          <p className="text-xs text-ink">{s.reasoning}</p>
          <p className="text-xs text-muted">Source: {s.model ? `${s.model}, ` : ""}{s.sourceLabel}</p>
          {s.status !== "pending" && s.finalComment && <p className="text-xs text-muted">Comment: {s.finalComment}</p>}
          {s.status === "pending" &&
            (locked ? (
              <p className="text-xs text-muted">Scores are locked: this suggestion waits until procurement unlocks them.</p>
            ) : blindBarred ? (
              <p className="text-xs text-muted">{BLIND_QUALITY_REASON}</p>
            ) : user.role === "legal" ? (
              <p className="text-xs text-muted">Users with the Legal role do not score offers.</p>
            ) : (
              <SuggestionForm
                label={`Suggestion for ${label}`}
                suggestedScore={s.suggestedScore}
                action={settleSuggestion.bind(null, { tenderId, suggestionId: s.id, suggestedScore: s.suggestedScore })}
              />
            ))}
        </div>
      )}

      {live && !locked && !blindBarred && s?.status !== "pending" && user.role !== "legal" && (
        <SuggestScoreForm
          label={`Suggest a score: ${label}`}
          action={suggestScore.bind(null, { tenderId, offerId: offer.offerId, criterionId: criterion.id })}
        />
      )}

      {cell.entries.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-bold text-ink underline">Scores and comments</summary>
          <ul className="mt-1 space-y-1">
            {cell.entries.map((e) => (
              <li key={e.scorerId} className="text-xs">
                <span className="font-extrabold tabular-nums">{e.score}</span> · {e.scorerName}
                {e.fromSuggestion ? " (from suggestion)" : ""}: {e.comment}
              </li>
            ))}
          </ul>
        </details>
      )}

      {criterion.name === "Commercial terms" && offer.commercialFlags.length > 0 && (
        <ul className="space-y-1.5" aria-label={`Related flags for ${offer.agencyName}`}>
          {offer.commercialFlags.map((f) => (
            <li key={f.key} className="space-y-0.5">
              <FlagBadge flag={f} />
              <p className="text-xs">{f.detail}</p>
              {f.quote ? <SourceQuote quote={f.quote} location={f.location} /> : <p className="text-xs text-muted">Not stated in the offer.</p>}
            </li>
          ))}
        </ul>
      )}

      {user.role === "legal" ? (
        !s && <p className="text-xs text-muted">Users with the Legal role do not score offers.</p>
      ) : locked ? (
        <p className="text-xs text-muted">{mine ? `Your score: ${mine.score}. ` : ""}Scores are locked: no changes until procurement unlocks them.</p>
      ) : blindBarred ? (
        <div className="space-y-1">
          <button type="button" className="btn btn-secondary text-xs" disabled aria-describedby={`blind-${criterion.id}-${offer.offerId}`}>
            {mine ? `Your score: ${mine.score}` : "Add your score"}
          </button>
          <p id={`blind-${criterion.id}-${offer.offerId}`} className="text-xs text-muted">
            {BLIND_QUALITY_REASON}
          </p>
        </div>
      ) : (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-bold text-ink underline">{mine ? `Your score: ${mine.score} (change)` : "Add your score"}</summary>
          <div className="mt-2">
            <ScoreForm
              label={`Your score: ${label}`}
              current={mine}
              action={saveScore.bind(null, { tenderId, offerId: offer.offerId, criterionId: criterion.id })}
            />
          </div>
        </details>
      )}
    </div>
  );
}

/** Blind scoring and the score lock (DS3): the state, who it affects, and procurement's controls. */
function ScoringControls({ tenderId, blinding, role }: { tenderId: string; blinding: TenderBlinding; role: string }) {
  const { state } = blinding;
  const procurement = role === "procurement";
  const auditHref = `/audit?tender=${tenderId}`;
  const notYours = "Only procurement changes this.";
  return (
    <section aria-labelledby="controls-heading" className="card grid gap-5 p-5 md:grid-cols-2">
      <h3 id="controls-heading" className="sr-only">
        Blind scoring and score lock
      </h3>
      <div className="space-y-2">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-extrabold">Blind scoring</span>
          <span className={`pill ${state.blindMode ? "pill-ask" : "pill-dark"}`}>{state.blindMode ? "On" : "Off"}</span>
        </p>
        {/* Live: after a change the form that saved it may be gone, so the new state is what gets announced. */}
        <p aria-live="polite" className="text-sm text-muted">
          {state.blindMode
            ? state.scoresLocked
              ? "On, but the scores are locked, so everyone sees the bidders' names."
              : "Marketing, media, brand and CRM scorers see Bidder A, Bidder B… and no offer documents until the scores are locked. Procurement and Legal see the names."
            : "Everyone sees the bidders' names. When on, quality scorers see Bidder A, Bidder B… until the scores are locked."}
        </p>
        <ActionButton
          action={changeBlindMode.bind(null, tenderId, !state.blindMode)}
          label={state.blindMode ? "Turn blind scoring off" : "Turn blind scoring on"}
          enabled={procurement}
          auditHref={auditHref}
        />
        {!procurement && <p className="text-xs text-muted">{notYours}</p>}
      </div>
      <div className="space-y-2">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-extrabold">Quality scores</span>
          <span className={`pill ${state.scoresLocked ? "pill-ok" : "pill-warn"}`}>{state.scoresLocked ? "Locked" : "Open"}</span>
        </p>
        <p aria-live="polite" className="text-sm text-muted">
          {state.scoresLocked
            ? `Locked by ${state.lockedByName ?? "procurement"}${state.lockedAt ? ` on ${formatCalendarDate(todayInPrague(state.lockedAt))}` : ""}: no score changes. A procurement proposal can be saved.`
            : "Scorers can add and change scores. Locking stops all score changes and allows the procurement proposal on the Memo tab."}
        </p>
        {state.scoresLocked ? (
          <UnlockScoresForm action={unlockQualityScores.bind(null, tenderId)} enabled={procurement} auditHref={auditHref} />
        ) : (
          <ActionButton
            action={lockQualityScores.bind(null, tenderId)}
            label="Lock scores"
            enabled={procurement}
            auditHref={auditHref}
            variant="btn-primary"
            id="lock-scores"
            focusAfter="unlock-reason"
          />
        )}
        {!procurement && <p className="text-xs text-muted">{notYours}</p>}
      </div>
    </section>
  );
}

export default async function ScoringPage({ params, searchParams }: PageProps<"/tenders/[id]/scoring">) {
  await connection();
  const { id } = await params;
  const [rawScoring, inputs, user, blinding, rawBeforeBlinding] = await Promise.all([getScoring(id), getCostInputs(id), getCurrentUser(), getBlinding(id), getScoresBeforeBlinding(id)]);
  if (!rawScoring || !inputs) notFound();
  // DS3: a blinded scorer sees Bidder A, B… in everything this page renders, option labels included.
  const scoring = blinding.blinder.deep(rawScoring);
  const beforeBlinding = blinding.blinder.deep(rawBeforeBlinding);
  const locked = blinding.state.scoresLocked;
  const barred = (c: ScoringCriterion) => blindBarsScore(blinding.state, c.kind, user.role);
  // Award options on the expected scenario (the composition of the best mix depends on the cost scenario).
  const options = blinding.blinder.deep(awardScenarios(scenarioOffers(inputs, dec("1")), inputs.countries, inputs.tender.coordinationCostEur));
  const byScore = compareAwardOptions(options, scoring);
  const optionScore = (oid: string) => {
    const r = options.find((x) => optionIdOf(x) === oid);
    return r ? (scoreOfScenario(r, scoring) ?? undefined) : undefined;
  };
  const optionLabel = (oid: string) => options.find((x) => optionIdOf(x) === oid)?.label ?? oid;
  const query = await searchParams;
  const view = await getCountryView(id, query.country);
  const inView = view.country;
  const summaryCountries = inView ? [inView] : scoring.countries;
  const matrixOffers = inView ? scoring.offers.filter((o) => o.countries.includes(inView)) : scoring.offers;
  // An offer's overall score and its hand scores belong to the offer as a whole (D4), not to one country.
  const offerCell = inView ? "offer" : undefined;
  const live = getLlmMode().mode === "live";

  return (
    <div className="space-y-8">
      <CountryNote note={view.note} />
      <div className="max-w-3xl space-y-2">
        <h2 className="text-lg font-black tracking-tight">Scoring</h2>
        <p className="text-sm text-muted">
          Weighted score = Σ weight × score ÷ 5 (0–100). Price is calculated per country on the expected scenario, whatever scenario the other pages
          show: 5 × the lowest complete total ÷ this offer&apos;s total. Every other criterion is scored 1–5 by people, with a comment, once per
          agency for all the countries it covers. Suggestions never count until a person accepts or changes them.
        </p>
        <ul className="flex flex-wrap gap-2 text-xs" aria-label="Criteria and weights">
          {scoring.criteria.map((c) => (
            <li key={c.id} className="rounded-control border border-input-line bg-card px-2 py-1" title={c.description}>
              {c.name} <span className="font-extrabold">{c.weight}</span>
            </li>
          ))}
        </ul>
      </div>

      <ScoringControls tenderId={id} blinding={blinding} role={user.role} />

      {blinding.state.blindMode && (
        <section aria-labelledby="before-blinding-heading" className="space-y-2">
          <h3 id="before-blinding-heading" className="text-base font-extrabold">
            Scored before blinding
          </h3>
          <p className="max-w-3xl text-sm text-muted">
            Quality scores given by someone who sees the bidders&apos; names. Nobody who sees the names can score a quality criterion while blind
            scoring is on, so these were all given before it was switched on.
          </p>
          {beforeBlinding.length === 0 ? (
            <p className="text-sm text-muted">None: every quality score came from a blinded scorer.</p>
          ) : (
            <ul className="card divide-y divide-line" aria-label="Quality scores given before blinding">
              {beforeBlinding.map((b) => (
                <li key={`${b.offerId}-${b.criterionName}-${b.scorerName}`} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
                  <span>
                    <span className="font-bold">{b.criterionName}</span> · {b.agencyName}
                  </span>
                  <span className="text-muted">
                    <span className="font-extrabold tabular-nums text-ink">{b.score}</span> by {b.scorerName}, {formatCalendarDate(todayInPrague(b.updatedAt))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="summary-heading" className="space-y-3">
        <h3 id="summary-heading" className="text-base font-extrabold">
          Weighted score by country
        </h3>
        <div className="card table-scroll">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Weighted score per offer and country, and overall (budget-weighted over the offer&apos;s countries)</caption>
            <thead className="bg-subtle text-left text-muted">
              <tr>
                <th scope="col" className="label-caps px-4 py-3.5">
                  Offer
                </th>
                {summaryCountries.map((c) => (
                  <th key={c} scope="col" className="label-caps px-4 py-3.5 text-right">
                    <abbr title={countryName(c)} className="no-underline">
                      {c}
                    </abbr>
                  </th>
                ))}
                <th scope="col" className="label-caps px-4 py-3.5 text-right" data-scope={offerCell}>
                  Overall (budget-weighted)
                  {inView && <span className="block text-xs font-normal uppercase tracking-wide text-muted">Whole offer · all its countries</span>}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {matrixOffers.map((o) => (
                <tr key={o.offerId}>
                  <th scope="row" className="px-4 py-3.5 text-left font-bold">
                    {o.agencyName}
                  </th>
                  {summaryCountries.map((c) => (
                    <td key={c} className="px-4 py-3.5 text-right tabular-nums">
                      {o.perCountry[c] ? (o.perCountry[c].weighted.value ? formatScore(o.perCountry[c].weighted.value) : "Incomplete") : <span className="text-muted">–</span>}
                    </td>
                  ))}
                  <td className="px-4 py-3.5 text-right font-extrabold tabular-nums" data-scope={offerCell}>
                    {o.overall ? formatScore(o.overall) : "Incomplete"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ScopeBlock scope="group" active={inView !== null}>
      <section aria-labelledby="options-heading" className="space-y-3">
        <h3 id="options-heading" className="text-base font-extrabold">
          Award options by score
        </h3>
        <p className="max-w-3xl text-sm text-muted">
          Expected scenario. Options within {formatScore(scoring.tender.scoreTolerancePoints)} points of each other are effectively equal on score; the
          memo then sets out the trade-off instead of ranking them.
        </p>
        <ul className="grid gap-3 md:grid-cols-3">
          {[...options]
            .sort((a, b) => (optionScore(optionIdOf(b))?.comparedTo(optionScore(optionIdOf(a)) ?? dec("0")) ?? 0))
            .map((r) => {
              const s = optionScore(optionIdOf(r));
              return (
                <li key={optionIdOf(r)} className="card p-5">
                  <div className="text-sm font-bold">{r.label}</div>
                  <div className="text-lg font-extrabold tabular-nums">{s ? `${formatScore(s)} / 100` : "Incomplete"}</div>
                  <ScoreBadge id={optionIdOf(r)} comparison={byScore} scoreOf={optionScore} labelOf={optionLabel} />
                </li>
              );
            })}
        </ul>
        <div className="max-w-sm">
          <ScoreToleranceForm
            action={updateScoreTolerance.bind(null, id)}
            value={scoring.tender.scoreTolerancePoints.toFixed(2)}
            auditHref={`/audit?tender=${id}`}
          />
        </div>
      </section>
      </ScopeBlock>

      <section aria-labelledby="matrix-heading" className="space-y-3">
        <h3 id="matrix-heading" className="text-base font-extrabold">
          {inView ? `Scores in ${countryName(inView)}` : "Scores by criterion"}
        </h3>
        {!inView && (
          <p className="max-w-3xl text-sm text-muted">Price is scored per country; pick a country in the header to see one country&apos;s price and weighted scores.</p>
        )}
        <div className="card table-scroll">
          <table className={`w-full table-fixed text-sm ${matrixMinWidth(matrixOffers.length)}`}>
            <caption className="sr-only">{inView ? `Scores by criterion in ${countryName(inView)}` : "Scores by criterion, price per country"}</caption>
            <thead className="bg-subtle text-left text-muted">
              <tr>
                <th scope="col" className="label-caps w-36 px-4 py-3.5 sm:w-44">
                  Criterion (weight)
                </th>
                {matrixOffers.map((o) => (
                  <th key={o.offerId} scope="col" className="label-caps px-4 py-3.5 text-ink">
                    {o.agencyName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {scoring.criteria.map((c) => (
                <tr key={c.id} id={`criterion-${c.id}`} className="scroll-mt-4">
                  <th scope="row" className="px-4 py-3.5 text-left font-bold text-ink">
                    {c.name} ({c.weight})<span className="mt-0.5 block text-xs font-normal text-muted">{c.description}</span>
                  </th>
                  {matrixOffers.map((o) => (
                    <td key={o.offerId} className="px-4 py-3.5">
                      {c.method === "price_formula" ? (
                        inView ? (
                          <PriceCell score={o.perCountry[inView]} />
                        ) : (
                          <PricesByCountry offer={o} />
                        )
                      ) : inView ? (
                        <div data-scope="offer" className="space-y-1">
                          <p className="label-caps text-muted">Whole offer · scored once per agency</p>
                          <HandScoreCell cell={o.hand[c.id]} criterion={c} offer={o} tenderId={id} user={user} live={live} locked={locked} blindBarred={barred(c)} />
                        </div>
                      ) : (
                        <HandScoreCell cell={o.hand[c.id]} criterion={c} offer={o} tenderId={id} user={user} live={live} locked={locked} blindBarred={barred(c)} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-subtle">
                <th scope="row" className="px-4 py-3.5 text-left font-extrabold">
                  {inView ? "Weighted score" : "Overall (budget-weighted)"}
                </th>
                {matrixOffers.map((o) => (
                  <td key={o.offerId} className="px-4 py-3.5">
                    {inView ? (
                      <Weighted w={o.perCountry[inView].weighted} />
                    ) : o.overall ? (
                      <span className="text-base font-extrabold tabular-nums">{formatScore(o.overall)}</span>
                    ) : (
                      <span className="pill pill-warn">Incomplete</span>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
