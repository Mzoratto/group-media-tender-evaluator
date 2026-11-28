import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ScopeBlock } from "@/components/scope";
import { MemoApprovalForm, PrintButton, ProposalForm } from "@/components/memo-approval";
import { getBlinding } from "@/db/queries/blinding";
import { getMemo, type MemoStatus, type OpenQuestionLink } from "@/db/queries/memo";
import { dec, formatMoney, formatScore } from "@/domain/calc";
import { approvalBlockers, type Memo, type MemoProposal } from "@/domain/memo";
import { REVIEW_STATUS_LABELS } from "@/domain/compliance-copy";
import { getCurrentUser } from "@/lib/current-user";
import { getCountryView } from "@/lib/tender-country-view";
import { approve, propose } from "./actions";

/** Items per list on paper, so the memo stays on one A4 page; the rest is counted ("+N more (see app)"). */
const PRINT_LIMIT = 4;
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Prague" });
const money = (v: string | null): string => (v ? formatMoney(dec(v), "EUR") : "incomplete");
const LEGAL: Record<string, string> = {
  none: "not sent to Legal",
  needs_review: REVIEW_STATUS_LABELS.needs_legal_review,
  reviewed: REVIEW_STATUS_LABELS.reviewed_by_legal,
  outdated: REVIEW_STATUS_LABELS.outdated,
};

function StatusBadge({ status }: { status: MemoStatus }) {
  if (status.kind === "not_approved") return <span className="pill pill-warn">Not approved</span>;
  const a = status.approval;
  if (status.kind === "approved") {
    return (
      <span className="pill pill-ok">
        Approved: {a.optionLabel}, by {a.approvedByName} on {dateFormat.format(a.approvedAt)}
      </span>
    );
  }
  return <span className="pill pill-warn">Approved version out of date</span>;
}

/** Four eyes on paper: who proposed, who approved, and whether the approved option differs from the proposal. */
function proposalNote(approval: { optionId: string; approvedByName: string }, proposal: MemoProposal | null | undefined): string {
  if (!proposal) return "";
  const differs = proposal.optionId !== approval.optionId ? ` The procurement proposal was ${proposal.optionLabel}.` : "";
  return ` Proposed by ${proposal.proposedByName}, approved by ${approval.approvedByName}.${differs}`;
}

/** On paper the reasons stop at about two lines, so the memo stays on one A4 page; the app keeps the full text. */
const PRINT_REASONS_CHARS = 280;
function printedReasons(reasons: string): string {
  const flat = reasons.replace(/\s+/g, " ").trim();
  return flat.length > PRINT_REASONS_CHARS ? `${flat.slice(0, PRINT_REASONS_CHARS).trimEnd()}… (full reasons in the app)` : flat;
}

/** A person's proposal, kept visually apart from the computed evidence. */
function ProposalSection({ proposal, children }: { proposal: MemoProposal | null; children: React.ReactNode }) {
  return (
    <section aria-labelledby="proposal-heading" className="space-y-2 rounded-card bg-ask-bg p-4 text-ask-fg print:space-y-0.5 print:p-1.5">
      <h3 id="proposal-heading" className="text-base font-extrabold print:text-[11px]">
        Procurement proposal
      </h3>
      {proposal ? (
        <div className="space-y-1 text-sm print:text-[10px]">
          <p>
            <span className="font-medium">{proposal.optionLabel}</span>, proposed by {proposal.proposedByName} on {dateFormat.format(new Date(proposal.proposedAt))}.
          </p>
          <p className="whitespace-pre-line print:hidden">{proposal.reasons}</p>
          <p className="hidden print:block">{printedReasons(proposal.reasons)}</p>
        </div>
      ) : (
        <p className="text-sm print:text-[10px]">No procurement proposal yet.</p>
      )}
      {children}
    </section>
  );
}

/** Lists that print at most PRINT_LIMIT items, with "+N more (see app)". */
function PrintLimited<T>({ items, render }: { items: T[]; render: (item: T, i: number) => React.ReactNode }) {
  return (
    <>
      {items.map((item, i) => (
        <li key={i} className={i >= PRINT_LIMIT ? "print:hidden" : undefined}>
          {render(item, i)}
        </li>
      ))}
      {items.length > PRINT_LIMIT && <li className="hidden text-muted print:list-item">+{items.length - PRINT_LIMIT} more (see app)</li>}
    </>
  );
}

function OptionsTable({ memo }: { memo: Memo }) {
  return (
    // The memo sits on the page, not a card: the scroll covers take the page colour.
    <div className="table-scroll [--scroll-cover:var(--color-page)]">
      <table className="w-full min-w-[560px] text-sm print:min-w-0 print:text-[10px]">
      <caption className="sr-only">Award options, expected scenario with the low–high range</caption>
      <thead className="text-left text-muted">
        <tr className="border-b border-line">
          <th scope="col" className="label-caps py-1.5 pr-3 print:text-[10px]">Option</th>
          <th scope="col" className="label-caps py-1.5 pr-3 print:text-[10px]">Agencies</th>
          <th scope="col" className="label-caps py-1.5 pr-3 text-right print:text-[10px]">Annual cost (expected)</th>
          <th scope="col" className="label-caps py-1.5 pr-3 text-right print:text-[10px]">Low – high</th>
          <th scope="col" className="label-caps py-1.5 text-right print:text-[10px]">Score</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {memo.options.map((o) => (
          <tr key={o.id}>
            <th scope="row" className="py-1.5 pr-3 text-left font-medium">{o.label}</th>
            <td className="py-1.5 pr-3">{o.agencies.length}</td>
            <td className="py-1.5 pr-3 text-right tabular-nums">{money(o.totalEur)}</td>
            <td className="py-1.5 pr-3 text-right tabular-nums text-muted">
              {money(o.lowEur)} – {money(o.highEur)}
            </td>
            <td className="py-1.5 text-right tabular-nums">{o.score ? formatScore(dec(o.score)) : "incomplete"}</td>
          </tr>
        ))}
      </tbody>
      </table>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5 break-inside-avoid print:space-y-0.5">
      <h3 className="label-caps text-muted print:text-[10px]">{title}</h3>
      {children}
    </section>
  );
}

/**
 * An open question's link to the clarifications log (all countries: the memo is group level, D41): its request when
 * one exists, else "Ask as a clarification" for a field the offer does not state; nothing for other open questions.
 */
function OpenQuestionAction({ tenderId, link }: { tenderId: string; link: OpenQuestionLink | undefined }) {
  if (!link || (!link.clarification && !link.notStated)) return null;
  const log = `/tenders/${tenderId}?view=clarifications&country=all`;
  return (
    <span className="print:hidden">
      {" "}
      {link.clarification ? (
        <Link href={`${log}#clarification-${link.clarification.id}`} className="font-medium underline">
          Clarification {link.clarification.ref}
        </Link>
      ) : (
        <Link href={`${log}&ask=${link.offerFieldId}#ask-bidder`} className="font-medium underline">
          Ask as a clarification
        </Link>
      )}
    </span>
  );
}

/** `links` (index-aligned with the open questions) only for the current memo; an approved snapshot shows none. */
function MemoBody({ memo, links }: { memo: Memo; links?: { tenderId: string; openQuestions: OpenQuestionLink[] } }) {
  return (
    <div className="space-y-5 print:space-y-1.5 print:text-[10px] print:leading-snug">
      <OptionsTable memo={memo} />
      <p className="rounded-card bg-subtle p-3 text-sm font-bold print:p-1.5 print:text-[10px]">{memo.scoreSummary.text}</p>

      <Section title="Trade-off">
        <ul className="list-disc space-y-0.5 pl-5 text-sm print:text-[10px]">
          {memo.tradeOff.cost.map((l) => (
            <li key={l}>{l}</li>
          ))}
          {memo.tradeOff.agencies.map((l) => (
            <li key={l}>{l}</li>
          ))}
          {memo.tradeOff.criteria.map((c) => (
            <li key={c.name}>
              {c.name} differs most between options (spread {c.spread}): {c.perOption.map((p) => `${p.label} ${p.score}`).join(", ")}.
            </li>
          ))}
          {memo.tradeOff.flags.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Section>

      <Section title="How the weights matter">
        <ul className="list-disc space-y-0.5 pl-5 text-sm print:text-[10px]">
          {memo.sensitivity.map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li>{memo.formulaEffect}</li>
        </ul>
      </Section>

      {memo.savings.length > 0 && (
        <Section title="Against the savings baseline">
          <ul className="list-disc space-y-0.5 pl-5 text-sm print:text-[10px]">
            {memo.savings.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-5 md:grid-cols-2 print:grid-cols-2 print:gap-3">
        <Section title={`Risks (${memo.risks.length})`}>
          <ul className="list-disc space-y-1 pl-5 text-sm print:space-y-0 print:text-[10px]">
            <PrintLimited
              items={memo.risks}
              render={(r) => (
                <>
                  <span className="font-medium">{r.agencyName}: {r.label}.</span> {r.detail}
                  {r.location ? ` (${r.location})` : ""}. Legal: {LEGAL[r.legal]}.
                </>
              )}
            />
          </ul>
        </Section>
        <Section title={`Open questions for agencies (${memo.openQuestions.length})`}>
          <ul className="list-disc space-y-1 pl-5 text-sm print:space-y-0 print:text-[10px]">
            <PrintLimited
              items={memo.openQuestions}
              render={(q, i) => (
                <>
                  {q.agencyName}: {q.text}
                  {links && <OpenQuestionAction tenderId={links.tenderId} link={links.openQuestions[i]} />}
                </>
              )}
            />
          </ul>
        </Section>
      </div>

      {memo.openPoints && (
        <Section title={`Open points (${memo.openPoints.length})`}>
          <ul className="list-disc space-y-1 pl-5 text-sm print:space-y-0 print:text-[10px]">
            <PrintLimited items={memo.openPoints} render={(p) => p} />
          </ul>
        </Section>
      )}

      {memo.figuresUsed && (
        <Section title="Figures used">
          <ul className="list-disc space-y-0.5 pl-5 text-sm print:text-[10px]">
            {memo.figuresUsed.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

export default async function MemoPage({ params, searchParams }: PageProps<"/tenders/[id]/memo">) {
  await connection();
  const { id } = await params;
  const [rawData, user, view, blinding] = await Promise.all([getMemo(id), getCurrentUser(), getCountryView(id, (await searchParams).country), getBlinding(id)]);
  if (!rawData) notFound();
  // DS3: a blinded scorer sees Bidder A, B… throughout, the stored proposal, approval and approved snapshot included.
  // Display only: the memo's hash and approval state were computed on the real names above.
  const data = blinding.blinder.deep(rawData);
  const { memo, status, openQuestionLinks } = data;
  const firstComplete = memo.options.find((o) => o.complete)?.id ?? "";
  const blockers = approvalBlockers(memo, user, firstComplete);

  // The memo covers the whole tender (its hash and approval do too): never filtered by country (D41).
  return (
    <ScopeBlock scope="group" active={view.country !== null}>
    <article className="space-y-6 print:space-y-2" aria-labelledby="memo-heading">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="memo-heading" className="text-lg font-black tracking-tight print:text-sm">
            Decision memo
          </h2>
          <p className="text-sm text-muted print:text-[10px]">
            {memo.title} · {dateFormat.format(new Date())} ·{" "}
            <span className="print:hidden">
              The evidence below is computed from the app&apos;s data and recommends nothing; the procurement proposal is a person&apos;s.{" "}
            </span>
            Demo with fictional data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={status} />
          <PrintButton />
        </div>
      </header>

      {status.kind === "out_of_date" && (
        <p role="alert" className="rounded-card bg-warn-bg p-3 text-sm text-warn-fg print:p-1.5 print:text-[10px]">
          Inputs changed after approval. The approved version is kept below; this version needs a new approval.
        </p>
      )}

      <ProposalSection proposal={memo.proposal ?? null}>
        {user.role === "procurement" && !blinding.state.scoresLocked ? (
          <p className="text-sm print:hidden">
            A proposal can be saved once the quality scores are locked (D54).{" "}
            <Link href={`/tenders/${id}/scoring`} className="underline">
              Lock them on the Scoring tab
            </Link>
            .
          </p>
        ) : user.role === "procurement" ? (
          <details className="print:hidden" open={!memo.proposal}>
            <summary className="cursor-pointer text-sm font-medium">{memo.proposal ? "Change the proposal" : "Enter a proposal"}</summary>
            <div className="mt-2">
              <ProposalForm
                action={propose.bind(null, id)}
                options={memo.options.map((o) => ({ id: o.id, label: o.label }))}
                current={memo.proposal ? { optionId: memo.proposal.optionId, reasons: memo.proposal.reasons } : null}
              />
            </div>
          </details>
        ) : (
          <p className="text-xs print:hidden">The procurement role enters the proposal (demo role switcher, not access control).</p>
        )}
      </ProposalSection>

      <h3 className="label-caps border-t border-line pt-4 text-muted print:pt-1 print:text-[10px]">
        Computed evidence
      </h3>
      <MemoBody memo={memo} links={{ tenderId: id, openQuestions: openQuestionLinks }} />

      <section aria-labelledby="approval-heading" className="card space-y-3 p-5 print:space-y-0.5 print:border-0 print:p-0">
        <h3 id="approval-heading" className="text-base font-extrabold print:text-[11px]">
          Approval
        </h3>
        {status.kind !== "not_approved" && (
          <p className="text-sm print:text-[10px]">
            {status.kind === "approved" ? "Approved" : "Last approved"}: <span className="font-medium">{status.approval.optionLabel}</span>, by{" "}
            {status.approval.approvedByName} on {dateFormat.format(status.approval.approvedAt)}. Reason: {status.approval.comment}
            {proposalNote(status.approval, status.approval.snapshot.proposal)}
          </p>
        )}
        {status.kind === "not_approved" && <p className="text-sm print:text-[10px]">Not approved.</p>}
        <div className="print:hidden">
          <MemoApprovalForm
            action={approve.bind(null, id)}
            options={memo.options.map((o) => ({ id: o.id, label: o.label, complete: o.complete }))}
            blockers={blockers}
            approverName={user.name}
          />
        </div>
      </section>

      {status.kind === "out_of_date" && (
        <details className="card p-5 print:hidden">
          <summary className="cursor-pointer text-sm font-medium">
            Approved version ({status.approval.optionLabel}, {dateFormat.format(status.approval.approvedAt)})
          </summary>
          <div className="mt-4">
            <MemoBody memo={status.approval.snapshot} />
          </div>
        </details>
      )}
    </article>
    </ScopeBlock>
  );
}
