import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NewOfferForm } from "@/components/new-offer-form";
import { getAgencyChoices } from "@/db/mutations/create-offer";
import { getBlinding } from "@/db/queries/blinding";
import { getTenderCountries, getTenderHeader } from "@/db/queries/tenders";
import { countryName } from "@/domain/countries";
import { llmModels } from "@/llm/config";
import { getLlmMode } from "@/lib/mode";
import { BLIND_ADD_REFUSAL } from "./events";

/** Slice 09: add an offer by live extraction. Offline, the page explains what live mode needs instead. */
export default async function NewOfferPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [tender, { viewerBlinded }] = await Promise.all([getTenderHeader(id), getBlinding(id)]);
  if (!tender) notFound();
  const { mode, missing } = getLlmMode();

  const heading = (
    <div className="max-w-3xl space-y-2">
      <p className="text-sm">
        <Link href={`/tenders/${id}/offers`} className="underline">
          ← Offers
        </Link>
      </p>
      <h2 className="text-lg font-black tracking-tight">Add an offer</h2>
    </div>
  );

  // Blind scoring (D53): adding an offer would show who already bid, so scorers do not add offers while it is on.
  if (viewerBlinded) {
    return (
      <div className="space-y-4">
        {heading}
        <p className="max-w-3xl text-sm">{BLIND_ADD_REFUSAL}</p>
      </div>
    );
  }

  if (mode !== "live") {
    return (
      <div className="space-y-4">
        {heading}
        <section aria-labelledby="offline-heading" className="card max-w-3xl space-y-3 p-5">
          <h3 id="offline-heading" className="text-base font-extrabold">
            Live extraction is off
          </h3>
          <p className="text-sm">
            Adding an offer reads its document with two live LLM calls, one for the fields and one for the contract terms. This server runs offline
            because these environment variables are not set:
          </p>
          <ul className="flex flex-wrap gap-2" aria-label="Missing environment variables">
            {missing.map((name) => (
              <li key={name}>
                <code className="rounded-control border border-line bg-subtle px-2 py-0.5 text-xs font-bold">{name}</code>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            Optional: LLM_MODEL_FLAGS for a separate contract-terms model (it falls back to LLM_MODEL). The seeded offers, their saved extractions and
            every other page keep working without them.
          </p>
        </section>
      </div>
    );
  }

  const [codes, agencies] = await Promise.all([getTenderCountries(id), getAgencyChoices(id)]);
  const models = llmModels();
  return (
    <div className="space-y-4">
      {heading}
      <p className="max-w-3xl text-sm text-muted">
        The document is turned into text on this server; only that text goes to the models. Fields come from {models.fields}, contract-term flags
        from {models.flags}. Code then checks every quote against the text. Everything lands as pending: nothing counts until a person reviews it.
      </p>
      <NewOfferForm tenderId={id} countries={codes.map((code) => ({ code, name: countryName(code) }))} agencies={agencies} />
    </div>
  );
}
