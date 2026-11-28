import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BriefEditor, GenerateBriefForm } from "@/components/brief-forms";
import { getTenderSetup } from "@/db/queries/tender-setup";
import { TENDER_TYPE_LABELS } from "@/domain/labels";
import { generateBriefAction, saveBriefAction } from "./actions";

const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Prague" }).format(d);

/** Slice 08 (D9): the draft RFQ, RFP or pitch brief from a fixed template, edited by the buyer. No LLM. */
export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const setup = await getTenderSetup(id);
  if (!setup) notFound();
  const { brief } = setup;
  // "An RFQ", "an RFP", "an agency pitch brief".
  const kind = setup.type === "pitch_brief" ? "agency pitch brief" : (TENDER_TYPE_LABELS[setup.type] ?? setup.type);

  return (
    <div className="space-y-4">
      <div className="max-w-3xl space-y-1 print:hidden">
        <h2 className="text-lg font-black tracking-tight">Draft brief</h2>
        <p className="text-sm text-muted">
          An {kind} drafted from a fixed template with this tender&rsquo;s scope, budgets, channel splits, requested terms and criteria, and an offer
          structure that mirrors what the extraction reads, so offers come back comparable. No LLM is involved. Edit it before sending.
        </p>
      </div>

      {brief.markdown === null ? (
        <section aria-labelledby="no-draft" className="card max-w-3xl space-y-3 p-5">
          <h3 id="no-draft" className="text-base font-extrabold">
            No draft yet
          </h3>
          <p className="text-sm">Generate the draft from the setup; you can edit and save it afterwards.</p>
          <GenerateBriefForm action={generateBriefAction.bind(null, id)} hasDraft={false} edited={false} />
        </section>
      ) : (
        <section aria-label="Draft brief" className="card space-y-4 p-5 print:border-0 print:p-0">
          <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
            <p className="text-sm text-muted">
              {brief.generatedAt ? `Generated ${when(brief.generatedAt)}` : "Generated"}
              {brief.edited ? " · edited since" : " · not edited"}
            </p>
            <div className="flex flex-wrap items-start gap-3">
              <a href={`/tenders/${id}/brief/download`} className="btn btn-secondary" download>
                Download .md
              </a>
              <GenerateBriefForm key={brief.generatedAt?.toISOString()} action={generateBriefAction.bind(null, id)} hasDraft edited={brief.edited} />
            </div>
          </div>
          <BriefEditor key={`${brief.generatedAt?.toISOString()}`} action={saveBriefAction.bind(null, id)} markdown={brief.markdown} />
          {/* On paper: the saved text, without the editor. */}
          <pre className="hidden font-sans text-sm leading-relaxed whitespace-pre-wrap print:block">{brief.markdown}</pre>
        </section>
      )}
    </div>
  );
}
