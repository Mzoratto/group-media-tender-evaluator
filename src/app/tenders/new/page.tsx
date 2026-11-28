import Link from "next/link";
import { connection } from "next/server";
import { TenderForm } from "@/components/tender-form";
import { newTenderValues } from "@/components/tender-form-values";
import { getNewTenderDefaults } from "@/db/queries/tender-setup";
import { todayInPrague } from "@/lib/today";
import { createTenderAction } from "./actions";

/** Slice 08: a new tender, set up in one form. It is open for offers, scoring and live extraction once saved. */
export default async function NewTenderPage() {
  await connection();
  const today = todayInPrague();
  const defaults = await getNewTenderDefaults(Number(today.slice(0, 4)) + 1);
  return (
    <div className="space-y-4">
      <div className="max-w-3xl space-y-2">
        <p className="text-sm">
          <Link href="/tenders" className="underline">
            ← Active tenders
          </Link>
        </p>
        <h1 className="text-3xl font-black tracking-tight">New tender</h1>
        <p className="text-sm text-muted">
          Scope, budgets, requested terms, savings baseline, exchange rates and the evaluation criteria. On saving, the reference CPMs are taken from
          the rate benchmarks (D3), and the draft brief can be generated from them. Every figure is fictional demo data.
        </p>
      </div>
      <TenderForm mode="create" initial={newTenderValues(defaults, today)} action={createTenderAction} />
    </div>
  );
}
