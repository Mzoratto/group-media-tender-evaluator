import { notFound } from "next/navigation";
import { connection } from "next/server";
import { MemoApprovalForm, PrintButton } from "@/components/memo-approval";
import { getMemo, type MemoStatus } from "@/db/queries/memo";
import { dec, formatMoney, formatScore } from "@/domain/calc";
import { approvalBlockers, type Memo } from "@/domain/memo";
import { REVIEW_STATUS_LABELS } from "@/domain/compliance-copy";
import { getCurrentUser } from "@/lib/current-user";
import { approve } from "./actions";

const PRINT_LIMIT = 5;
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Prague" });
const money = (v: string | null): string => (v ? formatMoney(dec(v), "EUR") : "incomplete");
const LEGAL: Record<string, string> = {
  none: "not sent to Legal",
  needs_review: REVIEW_STATUS_LABELS.needs_legal_review,
  reviewed: REVIEW_STATUS_LABELS.reviewed_by_legal,
  outdated: REVIEW_STATUS_LABELS.outdated,
};

function StatusBadge({ status }: { status: MemoStatus }) {
  if (status.kind === "not_approved") return <span className="rounded-full bg-amber-100 px-2.5 py-1 text-sm font-medium text-amber-950">Not approved</span>;
  const a = status.approval;
  if (status.kind === "approved") {
    return (
      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-sm font-medium text-emerald-900">
        Approved: {a.optionLabel}, by {a.approvedByName} on {dateFormat.format(a.approvedAt)}
      </span>
    );
  }
  return <span className="rounded-full bg-red-100 px-2.5 py-1 text-sm font-medium text-red-900">Approved version out of date</span>;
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
      {items.length > PRINT_LIMIT && <li className="hidden text-slate-500 print:list-item">+{items.length - PRINT_LIMIT} more (see app)</li>}
    </>
  );
}

function OptionsTable({ memo }: { memo: Memo }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm print:min-w-0 print:text-[10px]">
      <caption className="sr-only">Award options, expected scenario with the low–high range</caption>
      <thead className="text-left text-slate-600">
        <tr className="border-b border-slate-200">
          <th scope="col" className="py-1.5 pr-3 font-medium">Option</th>
          <th scope="col" className="py-1.5 pr-3 font-medium">Agencies</th>
          <th scope="col" className="py-1.5 pr-3 text-right font-medium">Annual cost (expected)</th>
          <th scope="col" className="py-1.5 pr-3 text-right font-medium">Low – high</th>
          <th scope="col" className="py-1.5 text-right font-medium">Score</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {memo.options.map((o) => (
          <tr key={o.id}>
            <th scope="row" className="py-1.5 pr-3 text-left font-medium">{o.label}</th>
            <td className="py-1.5 pr-3">{o.agencies.length}</td>
            <td className="py-1.5 pr-3 text-right tabular-nums">{money(o.totalEur)}</td>
            <td className="py-1.5 pr-3 text-right tabular-nums text-slate-600">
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
    <section className="space-y-1.5 break-inside-avoid">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500 print:text-[10px]">{title}</h3>
      {children}
    </section>
  );
}

function MemoBody({ memo }: { memo: Memo }) {
  return (
    <div className="space-y-5 print:space-y-2.5 print:text-[10px] print:leading-snug">
      <OptionsTable memo={memo} />
      <p className="rounded-md bg-slate-50 p-3 text-sm font-medium print:p-1.5 print:text-[10px]">{memo.scoreSummary.text}</p>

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
            <PrintLimited items={memo.openQuestions} render={(q) => `${q.agencyName}: ${q.text}`} />
          </ul>
        </Section>
      </div>
    </div>
  );
}

export default async function MemoPage({ params }: PageProps<"/tenders/[id]/memo">) {
  await connection();
  const { id } = await params;
  const [data, user] = await Promise.all([getMemo(id), getCurrentUser()]);
  if (!data) notFound();
  const { memo, status } = data;
  const firstComplete = memo.options.find((o) => o.complete)?.id ?? "";
  const blockers = approvalBlockers(memo, user, firstComplete);

  return (
    <article className="space-y-6 print:space-y-3" aria-labelledby="memo-heading">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="memo-heading" className="text-lg font-semibold print:text-sm">
            Decision memo
          </h2>
          <p className="text-sm text-slate-600 print:text-[10px]">
            {memo.title} · {dateFormat.format(new Date())} · built from the app&apos;s data; it lists the options and the evidence and recommends none
            by itself. Demo with fictional data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={status} />
          <PrintButton />
        </div>
      </header>

      {status.kind === "out_of_date" && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900 print:p-1.5 print:text-[10px]">
          Inputs changed after approval. The approved version is kept below; this version needs a new approval.
        </p>
      )}

      <MemoBody memo={memo} />

      <section aria-labelledby="approval-heading" className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 print:border-0 print:p-0">
        <h3 id="approval-heading" className="text-base font-semibold print:text-[11px]">
          Approval
        </h3>
        {status.kind !== "not_approved" && (
          <p className="text-sm print:text-[10px]">
            {status.kind === "approved" ? "Approved" : "Last approved"}: <span className="font-medium">{status.approval.optionLabel}</span>, by{" "}
            {status.approval.approvedByName} on {dateFormat.format(status.approval.approvedAt)}. Reason: {status.approval.comment}
          </p>
        )}
        {status.kind === "not_approved" && <p className="text-sm print:text-[10px]">Not approved. Every option above is proposed only.</p>}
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
        <details className="rounded-lg border border-slate-200 bg-white p-4 print:hidden">
          <summary className="cursor-pointer text-sm font-medium">
            Approved version ({status.approval.optionLabel}, {dateFormat.format(status.approval.approvedAt)})
          </summary>
          <div className="mt-4">
            <MemoBody memo={status.approval.snapshot} />
          </div>
        </details>
      )}
    </article>
  );
}
