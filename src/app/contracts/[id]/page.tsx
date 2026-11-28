import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ContractForm } from "@/components/contract-form";
import { getContract } from "@/db/queries/contracts";
import { BUCKET_LABELS, BUCKET_PILLS, contractTimeline } from "@/domain/contracts";
import { COUNTRY_CODES } from "@/domain/countries";
import { explicitCountryParam, withCountry } from "@/lib/country-view";
import { getCurrentUser } from "@/lib/current-user";
import { todayInPrague } from "@/lib/today";
import { setContractArchivedAction, updateContractAction } from "../actions";

const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Prague" }).format(d);

export default async function ContractPage({ params, searchParams }: PageProps<"/contracts/[id]">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const [contract, user] = await Promise.all([getContract(id), getCurrentUser()]);
  if (!contract) notFound();
  const today = todayInPrague();
  const timeline = contractTimeline(contract, today);
  const enabled = user.role === "procurement";
  // The list's explicit country choice: archiving returns to the list in the same view.
  const country = explicitCountryParam(query.country, COUNTRY_CODES);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-2">
        <Link href={withCountry("/contracts", country)} className="text-sm text-muted underline">
          ← All contracts
        </Link>
        <h1 className="text-3xl font-black tracking-tight">{contract.supplier}</h1>
        <p className="flex flex-wrap items-center gap-2">
          {contract.archived ? (
            <span className="pill pill-dark">Archived</span>
          ) : (
            <span className={`pill ${BUCKET_PILLS[timeline.bucket].className}`}>{BUCKET_LABELS[timeline.bucket]}</span>
          )}
          <span className={`text-sm font-bold ${timeline.bucket === "passed" && !contract.archived ? "text-warn-fg" : ""}`}>{timeline.summary}</span>
        </p>
        <p className="text-xs text-muted">
          Last changed by {contract.updatedByName}, {when(contract.updatedAt)} ·{" "}
          <Link href="/audit?entity=contract" className="underline">
            contract changes in the audit log
          </Link>
        </p>
        {query.restored === "1" && (
          <p role="status" className="rounded-control bg-ok-bg px-3 py-2 text-sm font-bold text-ok-fg">
            Restored: it counts in the windows again.
          </p>
        )}
      </div>

      <ContractForm
        mode="edit"
        action={updateContractAction.bind(null, contract.id)}
        today={today}
        enabled={enabled && !contract.archived}
        initial={{
          supplier: contract.supplier,
          countryCode: contract.countryCode,
          category: contract.category,
          annualValue: contract.annualValue,
          fxRate: contract.currency === "EUR" ? "" : contract.fxRatePerEur,
          fxDate: contract.fxDate,
          startDate: contract.startDate,
          endDate: contract.endDate,
          noticeDays: String(contract.noticeDays),
          autoRenewal: contract.autoRenewal,
          renewalTermMonths: contract.renewalTermMonths ? String(contract.renewalTermMonths) : "12",
        }}
      />

      <form action={setContractArchivedAction.bind(null, contract.id, !contract.archived, country)} className="card flex flex-wrap items-center gap-3 p-5">
        <button type="submit" className="btn btn-secondary" disabled={!enabled}>
          {contract.archived ? "Restore contract" : "Archive contract"}
        </button>
        <p className="text-xs text-muted">
          {contract.archived
            ? "Restoring puts it back in the notice deadline windows. Audited."
            : "Archiving takes it out of the windows; it stays in the archived list and the audit log. Audited."}
        </p>
      </form>
    </div>
  );
}
