import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BenchmarkBadges } from "@/components/benchmark-badge";
import { ReviewPill, SourceQuote, VerificationPill } from "@/components/field-status";
import { FlagBadge, LegalReviewPill } from "@/components/flag-badge";
import { CountryNote, ScopeBlock, scopeLabel, type Scope } from "@/components/scope";
import { LegalReviewForm } from "@/components/legal-review-form";
import { ConfirmForm, CorrectionForm } from "@/components/review-forms";
import { getReviewItems, offerFlags, waitsForLegal } from "@/db/queries/compliance";
import { getBenchmarkBadges, getBenchmarkRecords } from "@/db/queries/benchmarks";
import { getOfferReview, type ReviewField } from "@/db/queries/offers";
import { getTenderHeader } from "@/db/queries/tenders";
import { getCurrentUser } from "@/lib/current-user";
import { withCountry } from "@/lib/country-view";
import { getCountryView } from "@/lib/tender-country-view";
import { updateReviewStatus } from "../../compliance/actions";
import { countryCurrency, countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import { fieldFormDefaults, fieldFormKind } from "@/domain/field-input";
import { verifyQuote, type TextBlock } from "@/domain/quote-check";
import { DocumentScroller } from "@/components/document-scroller";
import { confirmField, correctField } from "./actions";

const anchor = (location: string): string => `doc-${location.replace(/[^A-Za-z0-9]+/g, "-")}`;
const fieldTitle = (f: Pick<ReviewField, "label" | "countryCode">): string => (f.countryCode ? `${f.label} · ${countryName(f.countryCode)}` : f.label);

/** The quote inside a block, matched with flexible whitespace; null when only the normalised text matches. */
function splitAtQuote(text: string, quote: string): [string, string, string] | null {
  const words = quote.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const match = new RegExp(words.join("\\s+")).exec(text);
  return match ? [text.slice(0, match.index), match[0], text.slice(match.index + match[0].length)] : null;
}

function DocumentPanel({ fileName, blocks, field }: { fileName: string; blocks: TextBlock[]; field: ReviewField | undefined }) {
  const doc = { format: "text" as const, sha256: "", blocks };
  const foundAt = field?.sourceQuote ? verifyQuote(doc, field.sourceQuote, field.sourceLocation).foundAt : null;
  const hitBlock = blocks.find((b) => b.location === foundAt);
  const parts = hitBlock && field?.sourceQuote ? splitAtQuote(hitBlock.text, field.sourceQuote) : null;
  return (
    <section aria-labelledby="doc-heading" className="space-y-2">
      <h2 id="doc-heading" className="text-base font-semibold">
        Document: {fileName}
      </h2>
      <p className="text-xs text-slate-600">Text read from the file. {foundAt ? `The passage for this field is highlighted (${foundAt}).` : "No passage to highlight for this field."}</p>
      <DocumentScroller
        key={field?.id}
        targetId={foundAt ? (parts ? "doc-mark" : anchor(foundAt)) : null}
        className="max-h-[70vh] space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-slate-900"
      >
        {blocks.map((b) => {
          const hit = b === hitBlock;
          return (
            <div
              key={b.location}
              id={anchor(b.location)}
              className={`scroll-mt-4 rounded ${hit ? "bg-amber-50 ring-1 ring-amber-300" : ""} p-1.5`}
            >
              <p className="text-xs font-medium text-slate-500">{b.location}</p>
              <p className="whitespace-pre-wrap">
                {hit && parts ? (
                  <>
                    {parts[0]}
                    <mark id="doc-mark" className="rounded bg-amber-200 px-0.5 text-slate-900">
                      {parts[1]}
                    </mark>
                    {parts[2]}
                  </>
                ) : (
                  b.text
                )}
              </p>
            </div>
          );
        })}
      </DocumentScroller>
    </section>
  );
}

export default async function OfferReviewPage({ params, searchParams }: PageProps<"/tenders/[id]/offers/[offerId]">) {
  await connection();
  const { id, offerId } = await params;
  const [review, tender, reviews, user] = await Promise.all([
    getOfferReview(id, offerId),
    getTenderHeader(id),
    getReviewItems(id),
    getCurrentUser(),
    getBenchmarkRecords(),
  ]);
  if (!review || !tender) notFound();
  const query = await searchParams;
  const str = (k: string): string => (typeof query[k] === "string" ? (query[k] as string) : "");
  const view = await getCountryView(id, query.country);
  const inView = view.country;
  const covers = !inView || review.countries.includes(inView);
  // In a country view: that country's fields and the whole-offer ones (D41), never another country's.
  const fields = review.fields.filter((f) => !inView || f.countryCode === null || f.countryCode === inView);
  const needsReview = fields.filter((f) => f.reviewStatus === "pending").length;

  const flags = offerFlags(review, tender, reviews);
  const benchmarks = await getBenchmarkBadges(id, [review]);
  const flagsOf = (f: ReviewField) => flags.filter((x) => x.sourceFieldId === f.id);
  const forLegal = fields.filter((f) => flagsOf(f).some((x) => waitsForLegal(x.review)));
  const isLegal = user.role === "legal";
  // Laura (role legal) starts on what waits for Legal; everyone else on what needs review.
  const requestedShow = str("show");
  const show: "open" | "all" | "legal" =
    requestedShow === "all" || requestedShow === "legal" || requestedShow === "open"
      ? requestedShow
      : isLegal && forLegal.length > 0
        ? "legal"
        : needsReview === 0
          ? "all"
          : "open";
  const listed = show === "open" ? fields.filter((f) => f.reviewStatus === "pending") : show === "legal" ? forLegal : fields;
  const selected = fields.find((f) => f.id === str("field")) ?? listed[0] ?? fields[0];
  const done = fields.find((f) => f.id === str("done"));
  const result = str("result");
  const base = `/tenders/${id}/offers/${offerId}`;
  const link = (href: string) => withCountry(href, view.param);
  const target = { tenderId: id, offerId, fieldId: selected?.id ?? "", show, country: inView, countryParam: view.param } as const;
  // In a country view, fields without a country are the offer's own terms ("Whole offer"), except fees quoted once for the whole group.
  const scopeOf = (f: ReviewField): Scope | null =>
    !inView || f.countryCode !== null ? null : f.fieldKey === "fixed_fee_annual" || f.fieldKey === "retainer_monthly" ? "group" : "offer";
  const groupMark = (f: ReviewField) => {
    const scope = scopeOf(f);
    return scope ? ` · ${scopeLabel(scope)}` : "";
  };

  return (
    <div className="space-y-6">
      <CountryNote note={view.note} />
      <div className="space-y-1">
        <Link href={link(`/tenders/${id}/offers`)} className="text-sm text-slate-600 hover:text-slate-900">
          ← All offers
        </Link>
        <h2 className="text-xl font-semibold">{review.agencyName}</h2>
        <p className="text-sm text-slate-600">
          {inView
            ? `${covers ? countryName(inView) : `Does not cover ${countryName(inView)}`} · the offer covers ${review.countries.length} ${review.countries.length === 1 ? "country" : "countries"}`
            : review.countries.map(countryName).join(", ")}{" "}
          · received {review.receivedOn} · Fields: {review.extractionLabel}
        </p>
        <p className={needsReview > 0 ? "font-medium text-amber-900" : "font-medium text-emerald-800"}>
          {needsReview > 0 ? `${needsReview} of ${fields.length} fields need review` : `All ${fields.length} fields reviewed`}
          {inView && <span className="ml-1 text-sm font-normal text-slate-600">({countryName(inView)} and whole-offer fields)</span>}
        </p>
        {!covers && (
          <p className="text-sm">
            <Link href={withCountry(base, "all")} className="underline">
              Show this offer for all countries
            </Link>
          </p>
        )}
      </div>

      <p role="status" aria-live="polite" className="text-sm">
        {done && (result === "confirmed" || result === "corrected") && (
          <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-900">
            {result === "confirmed" ? "Confirmed" : "Corrected"}: {fieldTitle(done)}.{" "}
            {needsReview > 0 && selected && selected.id !== done.id ? `Next: ${fieldTitle(selected)}.` : ""}
            {needsReview === 0 ? "Every field of this offer is reviewed." : ""}{" "}
            <Link href={`/audit?tender=${id}`} className="underline">
              Audit log
            </Link>
          </span>
        )}
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_minmax(0,1fr)]">
        <nav aria-label="Fields" className="space-y-2">
          <div className="flex flex-wrap gap-1 text-sm" role="group" aria-label="Which fields to list">
            {(["open", "legal", "all"] as const).map((s) => (
              <Link
                key={s}
                href={link(`${base}?show=${s}${selected ? `&field=${selected.id}` : ""}`)}
                aria-current={show === s ? "page" : undefined}
                className={`rounded-md px-2.5 py-1 ring-1 ring-inset ${show === s ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300"}`}
              >
                {s === "open" ? `Needs review (${needsReview})` : s === "legal" ? `Needs Legal review (${forLegal.length})` : `All fields (${fields.length})`}
              </Link>
            ))}
          </div>
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white text-sm lg:max-h-[70vh]">
            {listed.map((f) => (
              <li key={f.id} data-scope={scopeOf(f) ?? undefined}>
                <Link
                  href={link(`${base}?show=${show}&field=${f.id}`)}
                  aria-current={f.id === selected?.id ? "true" : undefined}
                  className={`block px-3 py-2 hover:bg-slate-50 ${f.id === selected?.id ? "bg-slate-100" : ""}`}
                >
                  <span className="block font-medium">
                    {fieldTitle(f)}
                    {groupMark(f)}
                  </span>
                  <span className="block truncate text-xs text-slate-600">{describeFieldValue(f.fieldKey, f.value)}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    <ReviewPill field={f} />
                    {f.verification !== "verified" && <VerificationPill verification={f.verification} />}
                    {flagsOf(f).map((x) => (
                      <FlagBadge key={x.key} flag={x} />
                    ))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {selected && (
          <section aria-labelledby="field-heading" className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
            <h2 id="field-heading" className="text-base font-semibold">
              {fieldTitle(selected)}
              {groupMark(selected)}
            </h2>
            <p className="text-lg font-medium">{describeFieldValue(selected.fieldKey, selected.value)}</p>
            <BenchmarkBadges badges={benchmarks.get(selected.id)} />
            <div className="flex flex-wrap gap-1">
              <VerificationPill verification={selected.verification} />
              <ReviewPill field={selected} />
            </div>
            {flagsOf(selected).map((flag) => (
              <div key={flag.key} className="space-y-2 rounded-md border border-orange-200 bg-orange-50/50 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <FlagBadge flag={flag} />
                  <LegalReviewPill review={flag.review} />
                </div>
                <p className="text-sm">{flag.detail}</p>
                {flag.review?.note && <p className="text-xs text-slate-600">Note: {flag.review.note}</p>}
                <LegalReviewForm
                  label={`${review.agencyName}: ${flag.detail}`}
                  canMarkReviewed={isLegal}
                  action={updateReviewStatus.bind(null, { tenderId: id, offerId, subjectType: "flag", subjectKey: flag.key })}
                />
              </div>
            ))}
            <SourceQuote quote={selected.sourceQuote} location={selected.sourceLocation} />
            {selected.sourceLocation && (
              <a href={`#${anchor(selected.sourceLocation)}`} className="text-xs font-medium underline">
                Show the passage in the document
              </a>
            )}
            {selected.verification === "unverified" && (
              <p className="text-sm text-red-800">
                The quote returned with this value does not appear in the document. Read the document and correct the value with a reason.
              </p>
            )}
            {selected.reviewStatus === "corrected" && (
              <dl className="space-y-1 text-sm">
                <div>
                  <dt className="inline text-slate-500">Extracted value: </dt>
                  <dd className="inline">{describeFieldValue(selected.fieldKey, selected.extractedValue)}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">Reason: </dt>
                  <dd className="inline">{selected.correctionReason}</dd>
                </div>
              </dl>
            )}

            {selected.reviewStatus === "pending" && (
              <ConfirmForm
                key={`confirm-${selected.id}`}
                action={confirmField.bind(null, target)}
                label={selected.verification === "not_stated" ? "Confirm: not stated in the offer" : "Confirm as extracted"}
                blockedReason={selected.verification === "unverified" ? "Cannot be confirmed as extracted: the quote is not in the document." : null}
              />
            )}
            <details className="rounded-md border border-slate-200 p-3" open={selected.verification === "unverified"}>
              <summary className="cursor-pointer text-sm font-medium">Correct this value</summary>
              <div className="mt-3">
                <CorrectionForm
                  key={`correct-${selected.id}`}
                  action={correctField.bind(null, target)}
                  kind={fieldFormKind(selected.fieldKey)}
                  defaults={fieldFormDefaults(selected.fieldKey, selected.value)}
                  currency={selected.countryCode ? countryCurrency(selected.countryCode) : "EUR"}
                />
              </div>
            </details>
          </section>
        )}

        <div className="lg:col-span-2 xl:col-span-1">
          <ScopeBlock scope="offer" active={inView !== null}>
            {review.document ? (
              <DocumentPanel fileName={review.document.fileName} blocks={review.document.blocks} field={selected} />
            ) : (
              <p className="text-sm text-slate-600">No document text stored for this offer.</p>
            )}
          </ScopeBlock>
        </div>
      </div>
    </div>
  );
}
