import Link from "next/link";
import { connection } from "next/server";
import { listAudit, listAuditTenders, type AuditRow } from "@/db/queries/audit";
import { getBlindersByTender } from "@/db/queries/blinding";
import { CHANNEL_LABELS, type Channel } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { AUDIT_ENTITY_LABELS, AUDIT_FIELD_LABELS } from "@/domain/labels";
import { FIELD_LABELS } from "@/domain/offer-fields";
import { FLAG_LABELS } from "@/domain/compliance-copy";
import type { FlagType } from "@/domain/flags";

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Long values (a draft brief) are kept whole in the log and shortened here. */
function showValue(value: unknown): string {
  if (value === null || value === undefined) return "none";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 300 ? `${text.slice(0, 300)}… (${text.length.toLocaleString("en-GB")} characters)` : text;
}

/** "Exchange rate · CZK", "Reference CPM · Czech Republic · TV", "Offer field · Wrzosmark Media · Audit rights". */
function subject(r: AuditRow): string {
  const label = AUDIT_ENTITY_LABELS[r.entity] ?? r.entity;
  const parts = r.entityId.split(":").slice(1);
  if (r.entity === "tender_fx_rate") return `${label} · ${parts[0]}`;
  if (r.entity === "tender_reference_cpm") return `${label} · ${countryName(parts[0])} · ${CHANNEL_LABELS[parts[1] as Channel] ?? parts[1]}`;
  if (r.entity === "tender_country") return `${label} · ${countryName(parts[0])}`;
  if (r.entity === "tender_channel_split") return `${label} · ${countryName(parts[0])} · ${CHANNEL_LABELS[parts[1] as Channel] ?? parts[1]}`;
  if (r.entity === "criterion") return `${label} · ${r.criterionName ?? "removed criterion"}`;
  if (r.entity === "contract") return `${label} · ${r.contractSupplier ?? "removed contract"}`;
  if ((r.entity === "offer_field" || r.entity === "negotiation_revision") && r.fieldKey) {
    const country = r.fieldCountry ? ` · ${countryName(r.fieldCountry)}` : "";
    return `${label} · ${r.agencyName ?? "removed offer"} · ${FIELD_LABELS[r.fieldKey] ?? r.fieldKey}${country}`;
  }
  if (r.entity === "offer") return `${label} · ${r.agencyName ?? "removed offer"}`;
  if (r.entity === "negotiation_round") return `${label} · ${r.agencyName ?? "removed offer"}`;
  // A request to one bidder names it; a bidder's question never names who asked.
  if (r.entity === "clarification") return r.agencyName ? `${label} · request to ${r.agencyName}` : `${label} · bidder question`;
  if (r.entity === "review_item") {
    // entityId: "<offer id>:<flag | checklist_item>:<flag key or item id>"
    const [, subjectType, flagType] = r.entityId.split(":");
    const what = subjectType === "flag" ? (FLAG_LABELS[flagType as FlagType] ?? flagType) : "Checklist item";
    return `${label} · ${r.agencyName ?? "removed offer"} · ${what}`;
  }
  if (r.entity === "score" || r.entity === "score_suggestion") {
    return `${label} · ${r.agencyName ?? "removed offer"} · ${r.criterionName ?? "removed criterion"}`;
  }
  if (r.entity === "flag_suggestion") {
    // entityId: "<offer id>:<flag type>:<suggestion id>"
    const [, flagType] = r.entityId.split(":");
    return `${label} · ${r.agencyName ?? "removed offer"} · ${FLAG_LABELS[flagType as FlagType] ?? flagType}`;
  }
  return label;
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Prague",
});

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  await connection();
  const query = await searchParams;
  const tenderId = one(query.tender) || undefined;
  const entity = one(query.entity) || undefined;
  const [tenders, listed, blinders] = await Promise.all([
    listAuditTenders(),
    listAudit({ tenderId, entity, page: Number(one(query.page) ?? "1") || 1 }),
    getBlindersByTender(),
  ]);
  // Blind scoring (DS3): each entry of a tender the viewer sees blind is rewritten with that tender's blinder, so the
  // subject label, note and old/new values carry no agency name. Entries without a tender stay as they are.
  const result = { ...listed, rows: listed.rows.map((r) => (r.tenderId ? (blinders.get(r.tenderId)?.deep(r) ?? r) : r)) };
  const pageHref = (page: number): string => {
    const params = new URLSearchParams();
    if (tenderId) params.set("tender", tenderId);
    if (entity) params.set("entity", entity);
    params.set("page", String(page));
    return `/audit?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-black tracking-tight">Audit log</h1>
        <p className="text-sm text-muted">
          Who changed which value, the old and new value, and when. Names come from the user menu at the bottom of the sidebar.
        </p>
      </div>

      <form method="get" className="card flex flex-wrap items-end gap-3 p-4 text-sm">
        <div className="w-full space-y-1 sm:w-auto">
          <label htmlFor="audit-tender" className="label-caps block text-muted">
            Tender
          </label>
          <select id="audit-tender" name="tender" defaultValue={tenderId ?? ""} className="field sm:w-auto">
            <option value="">All tenders</option>
            {tenders.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-entity" className="label-caps block text-muted">
            What changed
          </label>
          <select id="audit-entity" name="entity" defaultValue={entity ?? ""} className="field sm:w-auto">
            <option value="">Everything</option>
            {Object.entries(AUDIT_ENTITY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary">
          Filter
        </button>
      </form>

      {result.rows.length === 0 ? (
        <p className="card border-dashed p-6 text-sm text-muted">No changes recorded yet.</p>
      ) : (
        <div className="card table-scroll">
          <table className="w-full min-w-[900px] text-sm" aria-label="Recorded changes">
            <thead className="bg-subtle text-left">
              <tr>
                <th scope="col" className="label-caps px-4 py-3 text-muted">When (Prague time)</th>
                <th scope="col" className="label-caps px-4 py-3 text-muted">Who</th>
                <th scope="col" className="label-caps px-4 py-3 text-muted">Tender</th>
                <th scope="col" className="label-caps px-4 py-3 text-muted">What</th>
                <th scope="col" className="label-caps px-4 py-3 text-muted">Old value → new value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {result.rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">{timeFormat.format(r.at)}</td>
                  <td className="px-4 py-3.5 font-bold">{r.userName}</td>
                  <td className="px-4 py-3.5">
                    {r.tenderId && r.tenderTitle ? (
                      <Link href={`/tenders/${r.tenderId}`} className="underline">
                        {r.tenderTitle}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="block text-xs text-muted">{subject(r)}</span>
                    {AUDIT_FIELD_LABELS[r.field] ?? r.field}
                    {r.note && <span className="block text-xs text-muted">{r.note}</span>}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="relative inline-block max-w-md rounded-control bg-carbon px-2.5 py-1.5 font-mono text-xs break-words text-on-carbon-muted">
                      {showValue(r.oldValue)} <span aria-hidden>→</span>
                      <span className="sr-only">changed to</span> <span className="font-bold text-accent">{showValue(r.newValue)}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-3 text-sm">
          {result.page > 1 && (
            <Link href={pageHref(result.page - 1)} className="btn btn-secondary">
              Newer
            </Link>
          )}
          <span className="text-muted">
            Page {result.page} of {result.pages} · {result.total} changes
          </span>
          {result.page < result.pages && (
            <Link href={pageHref(result.page + 1)} className="btn btn-secondary">
              Older
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
