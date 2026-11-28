import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AddParticipantForm, CloseAuctionForm, CreateAuctionForm, RecordRoundForm } from "@/components/auction-forms";
import { CountryNote, ScopeBlock } from "@/components/scope";
import { getBlinding } from "@/db/queries/blinding";
import { getAuction, getAuctionCurrencies, getAdmittedAgencies, type AuctionView } from "@/db/queries/auction";
import { getTenderHeader } from "@/db/queries/tenders";
import { formatCalendarDate, formatDecimal, formatMoney, formatPct } from "@/domain/calc";
import { getCurrentUser } from "@/lib/current-user";
import { getCountryView } from "@/lib/tender-country-view";
import { todayInPrague } from "@/lib/today";
import { addParticipantAction, closeAuctionAction, createAuctionAction, recordRoundAction } from "./actions";

// E-auction log (slice 12): a reverse e-auction that ran in an external tool, recorded round by round. The page is
// tender-level, so a country view shows it whole, labelled "Whole tender". It never names a winner.

function SavingsCard({ auction }: { auction: AuctionView }) {
  const s = auction.savings;
  if (!s) {
    return (
      <section aria-labelledby="savings-heading" className="card space-y-2 p-5">
        <h3 id="savings-heading" className="text-base font-extrabold">
          Saving
        </h3>
        <p className="text-sm text-muted">No round 1 bids recorded yet: the saving shows once bids are in.</p>
      </section>
    );
  }
  const name = (id: string) => auction.participants.find((p) => p.id === id)?.name ?? "Unknown participant";
  const c = auction.currency;
  return (
    <section aria-labelledby="savings-heading" className="card space-y-4 p-5">
      <div className="space-y-1">
        <h3 id="savings-heading" className="text-base font-extrabold">
          Saving
        </h3>
        <p className="text-xs text-muted">Saving = lowest opening bid − lowest final bid</p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <dt className="label-caps text-muted">Saving ({c})</dt>
          <dd className="text-2xl font-black tabular-nums">{formatMoney(s.savingAmount, c)}</dd>
        </div>
        <div className="space-y-1">
          <dt className="label-caps text-muted">Saving (EUR)</dt>
          {auction.savingsEur ? (
            <dd className="space-y-1">
              <div className="text-2xl font-black tabular-nums">{formatMoney(auction.savingsEur.saving.eur, "EUR")}</div>
              <div className="text-xs break-words text-muted">{auction.savingsEur.saving.formula}</div>
              {auction.fx && auction.fx.currency !== "EUR" && (
                <div className="text-xs text-muted">
                  Tender rate: {auction.fx.source}, {formatCalendarDate(auction.fx.date)}
                </div>
              )}
            </dd>
          ) : (
            <dd className="text-sm text-warn-fg">The tender&apos;s exchange rates have no {c} rate. Add it in Setup to see the saving in EUR.</dd>
          )}
        </div>
        <div className="space-y-1">
          <dt className="label-caps text-muted">Saving (%)</dt>
          <dd className="space-y-1">
            <div className="text-2xl font-black tabular-nums">{formatPct(s.savingPct, 2)}</div>
            <div className="text-xs break-words text-muted">
              {formatDecimal(s.savingAmount, 2)} / {formatDecimal(s.lowestOpening, 2)} × 100 = {formatPct(s.savingPct, 2)}
            </div>
          </dd>
        </div>
      </dl>
      <p className="text-sm break-words">
        Lowest opening bid {formatMoney(s.lowestOpening, c)} ({name(s.lowestOpeningParticipantId)}, round 1) − lowest final bid {formatMoney(s.lowestFinal, c)} (
        {name(s.lowestFinalParticipantId)}) = {formatMoney(s.savingAmount, c)}
      </p>
      {s.tieNote && <p className="rounded-control bg-warn-bg px-3 py-2 text-sm text-warn-fg">{s.tieNote}</p>}
    </section>
  );
}

function BidMatrix({ auction }: { auction: AuctionView }) {
  if (auction.participants.length === 0) return <p className="text-sm text-muted">No participants yet.</p>;
  if (auction.rounds.length === 0) return <p className="text-sm text-muted">No rounds recorded yet.</p>;
  const c = auction.currency;
  const finalOf = (pid: string) => {
    const bids = Object.values(auction.matrix[pid] ?? {});
    return bids.length === 0 ? null : bids.reduce((last, b) => (b.round > last.round ? b : last));
  };
  return (
    <div className="card table-scroll">
      <table className="w-full min-w-[560px] text-sm" aria-label={`Bids by participant and round, in ${c}`}>
        <thead className="bg-subtle text-left text-muted">
          <tr>
            <th scope="col" className="label-caps px-4 py-3.5">
              Participant
            </th>
            {auction.rounds.map((r) => (
              <th key={r} scope="col" className="label-caps px-4 py-3.5 text-right">
                Round {r} ({c})
              </th>
            ))}
            <th scope="col" className="label-caps px-4 py-3.5 text-right">
              Final bid ({c})
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {auction.participants.map((p) => {
            const final = finalOf(p.id);
            return (
              <tr key={p.id}>
                <th scope="row" className="px-4 py-3.5 text-left font-medium">
                  {p.name}
                </th>
                {auction.rounds.map((r) => {
                  const b = auction.matrix[p.id]?.[r];
                  const lowest = b && auction.lowestPerRound[r]?.participantIds.includes(p.id);
                  return (
                    <td key={r} className="px-4 py-3.5 text-right align-top tabular-nums">
                      {b ? (
                        <div className="space-y-1">
                          <div className="whitespace-nowrap">{formatMoney(b.amount, c)}</div>
                          {lowest && <span className="pill pill-ok">Lowest in round {r}</span>}
                          {b.note && <div className="text-xs text-muted">Note: {b.note}</div>}
                        </div>
                      ) : (
                        <span className="text-muted">No bid</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-4 py-3.5 text-right align-top tabular-nums">
                  {final ? (
                    <div className="space-y-1">
                      <div className="font-bold whitespace-nowrap">{formatMoney(final.amount, c)}</div>
                      {final.round < auction.rounds[auction.rounds.length - 1] && <div className="text-xs text-muted">Last bid, round {final.round}</div>}
                      {auction.savings?.lowestFinalParticipantId === p.id && <span className="pill pill-dark">Lowest final bid</span>}
                    </div>
                  ) : (
                    <span className="text-muted">No bid</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t border-line bg-subtle">
          <tr>
            <th scope="row" className="label-caps px-4 py-3.5 text-left text-muted">
              Lowest bid
            </th>
            {auction.rounds.map((r) => (
              <td key={r} className="px-4 py-3.5 text-right font-bold whitespace-nowrap tabular-nums">
                {auction.lowestPerRound[r] ? formatMoney(auction.lowestPerRound[r].amount, c) : "–"}
              </td>
            ))}
            <td className="px-4 py-3.5 text-right font-bold whitespace-nowrap tabular-nums">{auction.savings ? formatMoney(auction.savings.lowestFinal, c) : "–"}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default async function AuctionPage({ params, searchParams }: PageProps<"/tenders/[id]/auction">) {
  await connection();
  const { id } = await params;
  const [rawTender, rawAuction, user, view, currencies, rawAdmitted, { blinder }] = await Promise.all([
    getTenderHeader(id),
    getAuction(id),
    getCurrentUser(),
    getCountryView(id, (await searchParams).country),
    getAuctionCurrencies(id),
    getAdmittedAgencies(id),
    getBlinding(id),
  ]);
  if (!rawTender) notFound();
  // Blind scoring (D53): participants, bids and the agencies offered to the participant form are blinded once here.
  const tender = blinder.deep(rawTender);
  const auction = blinder.deep(rawAuction);
  const admitted = blinder.deep(rawAdmitted);
  const canEdit = user.role === "procurement";
  const target = auction ? { tenderId: id, auctionId: auction.id } : null;
  const latestRound = auction?.rounds.at(-1) ?? 0;
  const taking = new Set(auction?.participants.map((p) => p.agencyId));

  return (
    <div className="space-y-6">
      <CountryNote note={view.note} />
      <ScopeBlock scope="tender" active={view.country !== null}>
        <div className="space-y-6">
          <div className="max-w-3xl space-y-2">
            <h2 className="text-xl font-black tracking-tight">E-auction log</h2>
            <p className="text-sm text-muted">
              A reverse e-auction that ran in an external tool, recorded round by round. The lowest final bid is shown; it is not an award.
            </p>
            <p className="text-sm font-bold">Award still goes through the decision memo&apos;s named approval.</p>
          </div>

          {tender.isSample && (
            <p className="rounded-card bg-warn-bg p-3 text-sm font-bold text-warn-fg">Sample tender: this auction never counts in reports or savings figures.</p>
          )}

          {!canEdit && auction?.status !== "closed" && (
            <p className="rounded-control bg-ask-bg px-3 py-2 text-sm text-ask-fg">
              Only the procurement role (Petra Valentová, Martin Krejčí) records e-auctions. Switch user at the bottom of the sidebar. The role switcher is not access
              control.
            </p>
          )}

          {!auction && (
            <section aria-labelledby="empty-heading" className="card space-y-4 p-5">
              <div className="space-y-1">
                <h3 id="empty-heading" className="text-base font-extrabold">
                  No auction recorded
                </h3>
                <p className="text-sm text-muted">Record the lot, currency and date first; then add the participants and their bids, round by round.</p>
              </div>
              <CreateAuctionForm action={createAuctionAction.bind(null, id)} currencies={currencies} today={todayInPrague()} enabled={canEdit} />
            </section>
          )}

          {auction && target && (
            <>
              <section aria-labelledby="auction-heading" className="card space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="auction-heading" className="text-base font-extrabold">
                    Auction
                  </h3>
                  {auction.status === "closed" ? (
                    <span className="pill pill-dark">Closed: read-only</span>
                  ) : (
                    <span className="pill pill-ask">Draft: editable</span>
                  )}
                </div>
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <div className="space-y-0.5 sm:col-span-3">
                    <dt className="label-caps text-muted">Lot</dt>
                    <dd className="break-words">{auction.lot}</dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="label-caps text-muted">Currency</dt>
                    <dd>{auction.currency}</dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="label-caps text-muted">Held on</dt>
                    <dd>{formatCalendarDate(auction.heldOn)}</dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="label-caps text-muted">Recorded by</dt>
                    <dd>
                      {auction.createdByName}
                      {auction.closedByName && auction.closedAt && (
                        <span className="text-muted">
                          {" "}
                          · closed by {auction.closedByName} on {formatCalendarDate(todayInPrague(auction.closedAt))}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              <SavingsCard auction={auction} />

              <section aria-labelledby="matrix-heading" className="space-y-3">
                <h3 id="matrix-heading" className="text-base font-extrabold">
                  Bids by round
                </h3>
                <BidMatrix auction={auction} />
              </section>

              {auction.status === "draft" && (
                <>
                  <section aria-labelledby="participants-heading" className="card space-y-3 p-5">
                    <h3 id="participants-heading" className="text-base font-extrabold">
                      Participants
                    </h3>
                    <p className="text-sm text-muted">Only agencies with an offer in this tender can take part.</p>
                    <AddParticipantForm
                      action={addParticipantAction.bind(null, target)}
                      agencies={admitted.filter((a) => !taking.has(a.id))}
                      enabled={canEdit}
                    />
                  </section>

                  {auction.participants.length > 0 && (
                    <section aria-labelledby="round-heading" className="card space-y-3 p-5">
                      <h3 id="round-heading" className="text-base font-extrabold">
                        Record a round
                      </h3>
                      <RecordRoundForm
                        key={`${latestRound}-${auction.participants.length}`}
                        action={recordRoundAction.bind(null, { ...target, participantIds: auction.participants.map((p) => p.id) })}
                        participants={auction.participants.map((p) => {
                          const last = auction.bids.filter((b) => b.participantId === p.id).at(-1);
                          return { id: p.id, name: p.name, previous: last ? `${formatMoney(last.amount, auction.currency)} (round ${last.round})` : null };
                        })}
                        latestRound={latestRound}
                        enabled={canEdit}
                      />
                    </section>
                  )}

                  <section aria-labelledby="close-heading" className="card space-y-3 p-5">
                    <h3 id="close-heading" className="text-base font-extrabold">
                      Close the auction
                    </h3>
                    <CloseAuctionForm action={closeAuctionAction.bind(null, target)} enabled={canEdit} canClose={auction.canClose} />
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </ScopeBlock>
    </div>
  );
}
