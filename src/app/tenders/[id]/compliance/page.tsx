import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SourceQuote } from "@/components/field-status";
import { FlagBadge, LegalReviewPill } from "@/components/flag-badge";
import { CountryNote } from "@/components/scope";
import { LegalReviewForm } from "@/components/legal-review-form";
import { getTenderCompliance, waitsForLegal, type ReviewView } from "@/db/queries/compliance";
import { COMPLIANCE_COPY, FLAG_KIND_LABELS, TOPIC_LABELS } from "@/domain/compliance-copy";
import { countryName } from "@/domain/countries";
import { getCurrentUser } from "@/lib/current-user";
import { withCountry } from "@/lib/country-view";
import { getCountryView } from "@/lib/tender-country-view";
import { updateReviewStatus } from "./actions";

function ReviewNote({ review }: { review: ReviewView | null }) {
  if (!review?.note) return null;
  return <p className="text-xs text-slate-600">Note: {review.note}</p>;
}

export default async function CompliancePage({ params, searchParams }: PageProps<"/tenders/[id]/compliance">) {
  await connection();
  const { id } = await params;
  const [compliance, user, view] = await Promise.all([getTenderCompliance(id), getCurrentUser(), getCountryView(id, (await searchParams).country)]);
  if (!compliance) notFound();
  const isLegal = user.role === "legal";
  const inView = view.country;
  // Country view (D41, D45): that country's flags and checklist items; flags without a country are the offer's own ("Whole offer").
  const offers = compliance.offers
    .filter((o) => !inView || o.countries.includes(inView))
    .map((o) => ({
      ...o,
      flags: o.flags.filter((f) => !inView || f.countryCode === null || f.countryCode === inView),
      checklist: o.checklist.filter((item) => !inView || item.countryCode === inView),
    }));

  return (
    <div className="space-y-8">
      <CountryNote note={view.note} />
      <div className="max-w-3xl space-y-2">
        <h2 className="text-lg font-semibold">Contract flags and Legal review</h2>
        <p className="text-sm text-slate-600">{COMPLIANCE_COPY.pageIntro}</p>
        <p className="text-xs text-slate-500">{COMPLIANCE_COPY.legalOnly}</p>
      </div>

      {offers.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
          {inView ? `No offer covers ${countryName(inView)}.` : "No offers received yet."}
        </p>
      )}

      {offers.map((offer) => {
        const waiting = [...offer.flags, ...offer.checklist].filter((x) => waitsForLegal(x.review)).length;
        return (
          <section key={offer.offerId} aria-labelledby={`offer-${offer.offerId}`} className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id={`offer-${offer.offerId}`} className="text-base font-semibold">
                {offer.agencyName}
              </h3>
              <p className="text-sm text-slate-600">
                {offer.flags.length} {offer.flags.length === 1 ? "flag" : "flags"}
                {waiting > 0 ? ` · ${waiting} waiting for Legal` : ""}
              </p>
            </div>

            {offer.flags.length === 0 ? (
              <p className="text-sm text-slate-600">{COMPLIANCE_COPY.noFlags}</p>
            ) : (
              <ul className="divide-y divide-slate-100" aria-label={`Flags for ${offer.agencyName}`}>
                {offer.flags.map((flag) => (
                  <li
                    key={flag.key}
                    data-scope={inView && flag.countryCode === null ? "offer" : undefined}
                    className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_18rem]"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <FlagBadge flag={flag} />
                        <span className="text-xs text-slate-500">{FLAG_KIND_LABELS[flag.kind]}</span>
                        {inView && flag.countryCode === null && <span className="text-xs uppercase tracking-wide text-slate-500">Whole offer</span>}
                        <LegalReviewPill review={flag.review} />
                      </div>
                      <p className="text-sm">{flag.detail}</p>
                      {flag.quote ? (
                        <SourceQuote quote={flag.quote} location={flag.location} />
                      ) : (
                        <p className="text-xs text-slate-600">Not stated in the offer.</p>
                      )}
                      <ReviewNote review={flag.review} />
                      {flag.sourceFieldId && (
                        <Link href={withCountry(`/tenders/${id}/offers/${offer.offerId}?show=all&field=${flag.sourceFieldId}`, view.param)} className="text-xs font-medium underline">
                          Open the field and its passage
                        </Link>
                      )}
                    </div>
                    <LegalReviewForm
                      label={`${offer.agencyName}: ${flag.detail}`}
                      canMarkReviewed={isLegal}
                      explainVisibly={false}
                      action={updateReviewStatus.bind(null, { tenderId: id, offerId: offer.offerId, subjectType: "flag", subjectKey: flag.key })}
                    />
                  </li>
                ))}
              </ul>
            )}

            <details className="rounded-md border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Country checklists ({offer.checklist.length} items for {(inView ? [inView] : offer.countries).map(countryName).join(", ")})
              </summary>
              {offer.checklist.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">
                  {COMPLIANCE_COPY.noItems}{" "}
                  <Link href="/compliance/checklists" className="underline">
                    Checklists
                  </Link>
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {offer.checklist.map((item) => (
                    <li key={item.id} className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_18rem]">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500">
                          {countryName(item.countryCode)} · {TOPIC_LABELS[item.topic]}
                        </p>
                        <p className="text-sm">{item.text}</p>
                        <LegalReviewPill review={item.review} />
                        <ReviewNote review={item.review} />
                      </div>
                      <LegalReviewForm
                        label={`${offer.agencyName}: ${item.text}`}
                        canMarkReviewed={isLegal}
                        explainVisibly={false}
                        action={updateReviewStatus.bind(null, { tenderId: id, offerId: offer.offerId, subjectType: "checklist_item", subjectKey: item.id })}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </details>
          </section>
        );
      })}
    </div>
  );
}
