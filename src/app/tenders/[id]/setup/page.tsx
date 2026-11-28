import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { TenderForm } from "@/components/tender-form";
import { formValuesFromSetup } from "@/components/tender-form-values";
import { CRITERIA_LOCK_MESSAGE } from "@/db/mutations/blind-scoring";
import { getBlinding } from "@/db/queries/blinding";
import { getMissingReferenceCpms, getTenderSetup } from "@/db/queries/tender-setup";
import { CHANNEL_LABELS, type Channel } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { withCountry } from "@/lib/country-view";
import { updateTenderAction } from "./actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Slice 08: the tender's setup, editable; every change audited. Right after creation it says what to do next. */
export default async function SetupPage({ params, searchParams }: Props) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const setup = await getTenderSetup(id);
  if (!setup) notFound();
  const [missing, blinding] = await Promise.all([getMissingReferenceCpms(id), getBlinding(id)]);
  const country = typeof query.country === "string" ? query.country : null;

  return (
    <div className="space-y-4">
      {query.created === "1" && (
        <section role="status" aria-labelledby="created-heading" className="card space-y-2 border-ok-fg p-5">
          <h2 id="created-heading" className="text-base font-extrabold">
            Tender {setup.reference} created
          </h2>
          <p className="text-sm">
            It is open for offers now: add them on the{" "}
            <Link href={`/tenders/${id}/offers`} className="underline">
              Offers tab
            </Link>
            . Next: the{" "}
            <Link href={`/tenders/${id}/brief`} className="font-bold underline">
              draft brief
            </Link>
            .
          </p>
          {missing.length > 0 && (
            <p className="text-sm">
              Insufficient benchmark for {missing.length} {missing.length === 1 ? "pair" : "pairs"}: enter a reference CPM on the{" "}
              <Link href={withCountry(`/tenders/${id}/costs`, country)} className="underline">
                Costs tab
              </Link>{" "}
              ({missing.map((m) => `${countryName(m.country)} ${CHANNEL_LABELS[m.channel as Channel] ?? m.channel}, n = ${m.n}`).join("; ")}). Until then
              those countries stay incomplete.
            </p>
          )}
        </section>
      )}
      <div className="max-w-3xl space-y-1">
        <h2 className="text-lg font-black tracking-tight">Setup</h2>
        <p className="text-sm text-muted">
          Changing countries, budgets, splits or rates recalculates the Costs tab. Removing a country that has offer fields asks you to confirm first.
          {setup.isSample && " This is a test sample tender: it never counts in reports (D22); this form cannot change that."}
        </p>
      </div>
      <TenderForm
        mode="edit"
        initial={formValuesFromSetup(setup)}
        action={updateTenderAction.bind(null, id)}
        countriesWithOfferFields={setup.countriesWithOfferFields}
        scoredCriterionIds={setup.scoredCriterionIds}
        criteriaLock={blinding.state.scoresLocked ? { reason: CRITERIA_LOCK_MESSAGE, unlockHref: `/tenders/${id}/scoring#controls-heading` } : null}
      />
    </div>
  );
}
