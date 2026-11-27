import Link from "next/link";
import { connection } from "next/server";
import { AddChecklistItemForm, ChecklistItemControls } from "@/components/checklist-forms";
import { getChecklist } from "@/db/queries/compliance";
import { COMPLIANCE_COPY, TOPIC_LABELS } from "@/domain/compliance-copy";
import { COUNTRY_CODES, countryName } from "@/domain/countries";
import { getCurrentUser } from "@/lib/current-user";
import { addItem, archiveItem, editItem } from "./actions";

const TOPICS = ["gambling_advertising", "sponsorship"] as const;

export default async function ChecklistsPage({ searchParams }: PageProps<"/compliance/checklists">) {
  await connection();
  const query = await searchParams;
  const requested = typeof query.country === "string" ? query.country : "";
  const country = (COUNTRY_CODES as readonly string[]).includes(requested) ? requested : COUNTRY_CODES[0];
  const showArchived = query.archived === "1";
  const [items, user] = await Promise.all([getChecklist(country, showArchived), getCurrentUser()]);
  const isLegal = user.role === "legal";
  const href = (c: string, archived: boolean) => `/compliance/checklists?country=${c}${archived ? "&archived=1" : ""}`;

  return (
    <div className="space-y-6">
      <div className="max-w-3xl space-y-2">
        <h1 className="text-2xl font-black tracking-tight">Country checklists</h1>
        <p className="text-sm text-muted">{COMPLIANCE_COPY.checklistIntro}</p>
        <p className="text-xs text-muted">{COMPLIANCE_COPY.legalOnly}</p>
      </div>

      <nav aria-label="Country" className="flex flex-wrap gap-1.5">
        {COUNTRY_CODES.map((c) => (
          <Link
            key={c}
            href={href(c, showArchived)}
            aria-current={c === country ? "page" : undefined}
            className={`rounded-control px-3 py-1 text-sm font-bold ${
              c === country ? "bg-carbon text-on-carbon" : "btn-secondary"
            }`}
          >
            {countryName(c)}
          </Link>
        ))}
      </nav>
      <Link href={href(country, !showArchived)} className="inline-block text-sm underline">
        {showArchived ? "Hide archived items" : "Show archived items"}
      </Link>

      {TOPICS.map((topic) => {
        const list = items.filter((i) => i.topic === topic);
        return (
          <section key={topic} aria-labelledby={`topic-${topic}`} className="card space-y-3 p-5">
            <h2 id={`topic-${topic}`} className="text-base font-extrabold">
              {TOPIC_LABELS[topic]} · {countryName(country)}
            </h2>
            {list.length === 0 ? (
              <p className="text-sm text-muted">{COMPLIANCE_COPY.noItems}</p>
            ) : (
              <ul className="divide-y divide-line">
                {list.map((item) => (
                  <li key={item.id} className="space-y-1 py-3">
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {item.isPlaceholder && <span className="pill pill-ask">Placeholder</span>}
                      {item.archived && <span className="pill pill-dark">Archived</span>}
                      <span className="text-muted">Last changed by {item.updatedByName}</span>
                    </div>
                    <ChecklistItemControls
                      key={`${item.id}-${item.text}-${item.archived}`}
                      text={item.text}
                      archived={item.archived}
                      enabled={isLegal}
                      editAction={editItem.bind(null, item.id)}
                      archiveAction={archiveItem.bind(null, item.id, !item.archived)}
                    />
                  </li>
                ))}
              </ul>
            )}
            <AddChecklistItemForm action={addItem.bind(null, country, topic)} enabled={isLegal} topicLabel={`${TOPIC_LABELS[topic]} · ${countryName(country)}`} />
          </section>
        );
      })}
    </div>
  );
}
