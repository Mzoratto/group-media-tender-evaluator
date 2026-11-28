import { getBlinding } from "@/db/queries/blinding";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BenchmarkBadges } from "@/components/benchmark-badge";
import { ReviewPill, SourceQuote, VerificationPill } from "@/components/field-status";
import { FlagBadge, LegalReviewPill } from "@/components/flag-badge";
import { Disagreements } from "@/components/flag-suggestions";
import { CountryNote, ScopeBlock, scopeLabel, type Scope } from "@/components/scope";
import { LegalReviewForm } from "@/components/legal-review-form";
import { CommentForm, ConfirmForm, CorrectionForm } from "@/components/review-forms";
import { getReviewItems, offerFlags, waitsForLegal } from "@/db/queries/compliance";
import { getBenchmarkBadges, getBenchmarkRecords } from "@/db/queries/benchmarks";
import { getFieldComments, getOfferReview, type ReviewField } from "@/db/queries/offers";
import { getFlagSuggestions } from "@/db/queries/flag-suggestions";
import { getTenderHeader } from "@/db/queries/tenders";
import { getCurrentUser } from "@/lib/current-user";
import { withCountry } from "@/lib/country-view";
import { getCountryView } from "@/lib/tender-country-view";
import { decideFlagSuggestionAction, updateReviewStatus } from "../../compliance/actions";
import { countryCurrency, countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import { fieldFormDefaults, fieldFormKind } from "@/domain/field-input";
import { COST_FIELD_LOCK_REASON, feedsCostModel } from "@/domain/offer-fields";
import { verifyQuote, type TextBlock } from "@/domain/quote-check";
import { provenanceText } from "@/domain/provenance";
import { usageText } from "@/domain/llm-usage";
import { getOfferLlmUsage } from "@/db/queries/llm-usage";
import { DocumentScroller } from "@/components/document-scroller";
import { commentOnField, confirmField, correctField } from "./actions";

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
      <h2 id="doc-heading" className="text-base font-extrabold">
        Document: {fileName}
      </h2>
      <p className="text-xs text-muted">Text read from the file. {foundAt ? `The passage for this field is highlighted (${foundAt}).` : "No passage to highlight for this field."}</p>
      <DocumentScroller
        key={field?.id}
        targetId={foundAt ? (parts ? "doc-mark" : anchor(foundAt)) : null}
        className="card max-h-[70vh] space-y-3 overflow-y-auto p-4 text-sm leading-relaxed"
      >
        {blocks.map((b) => {
          const hit = b === hitBlock;
          return (
            <div
              key={b.location}
              id={anchor(b.location)}
              className={`scroll-mt-4 rounded-control ${hit ? "bg-subtle ring-1 ring-input-line" : ""} p-1.5`}
            >
              <p className="text-xs font-medium text-muted">{b.location}</p>
              <p className="whitespace-pre-wrap">
                {hit && parts ? (
                  <>
                    {parts[0]}
                    <mark id="doc-mark" className="rounded bg-warn-bg px-0.5 text-ink">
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
  const [rawReview, rawTender, rawReviews, user, , rawSuggestions, llmUsage, { blinder, viewerBlinded }] = await Promise.all([
    getOfferReview(id, offerId),
    getTenderHeader(id),
    getReviewItems(id),
    getCurrentUser(),
    getBenchmarkRecords(),
    getFlagSuggestions(id),
    getOfferLlmUsage(offerId),
    getBlinding(id),
  ]);
  if (!rawReview || !rawTender) notFound();
  // Blind scoring (D53): the document (its file name and text) never reaches a blinded viewer; the rest is blinded once.
  const review = blinder.deep(viewerBlinded ? { ...rawReview, document: null } : rawReview);
  const tender = blinder.deep(rawTender);
  const reviews = blinder.deep(rawReviews);
  const suggestions = blinder.deep(rawSuggestions);
  const query = await searchParams;
  const str = (k: string): string => (typeof query[k] === "string" ? (query[k] as string) : "");
  const view = await getCountryView(id, query.country);
  const inView = view.country;
  const covers = !inView || review.countries.includes(inView);
  // In a country view: that country's fields and the whole-offer ones (D41), never another country's.
  const fields = review.fields.filter((f) => !inView || f.countryCode === null || f.countryCode === inView);
  const needsReview = fields.filter((f) => f.reviewStatus === "pending").length;
  const provenance = provenanceText(review.extractionLabel, review.provenance);
  const usage = usageText(llmUsage);
  // D29: pending suggestions the fields do not reflect, in this view, sit above the field list until resolved.
  const disagreements = (suggestions.get(offerId) ?? []).filter(
    (s) => s.status === "pending" && s.agreement.status === "disagrees" && (!inView || s.countryCode === null || s.countryCode === inView),
  );

  const flags = offerFlags(review, tender, reviews);
  const benchmarks = blinder.deep(await getBenchmarkBadges(id, [rawReview]));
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
  // After PR #20: figures that feed the cost model are confirmed or corrected by procurement only; others comment.
  const costLocked = selected ? feedsCostModel(selected.fieldKey) && user.role !== "procurement" : false;
  const comments = selected ? blinder.deep(await getFieldComments(selected.id)) : [];
  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Prague" });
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
        <Link href={link(`/tenders/${id}/offers`)} className="text-sm text-muted hover:text-ink">
          ← All offers
        </Link>
        <h2 className="text-xl font-black tracking-tight">{review.agencyName}</h2>
        <p className="text-sm text-muted">
          {inView
            ? `${covers ? countryName(inView) : `Does not cover ${countryName(inView)}`} · the offer covers ${review.countries.length} ${review.countries.length === 1 ? "country" : "countries"}`
            : review.countries.map(countryName).join(", ")}{" "}
          · received {review.receivedOn}
        </p>
        <p className="text-xs text-muted">{provenance.fields}</p>
        <p className="text-xs text-muted">{provenance.flags}</p>
        <div className="text-xs text-muted">
          <p>{usage.total}</p>
          {usage.lines.length > 0 && (
            <ul className="pl-3">
              {usage.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-sm">
          <span className={needsReview > 0 ? "pill pill-warn" : "pill pill-ok"}>
            {needsReview > 0 ? `${needsReview} of ${fields.length} fields need review` : `All ${fields.length} fields reviewed`}
          </span>
          {inView && <span className="ml-1 text-sm font-normal text-muted">({countryName(inView)} and whole-offer fields)</span>}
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
          <span className="rounded-control bg-ok-bg px-2 py-1 text-ok-fg">
            {result === "confirmed" ? "Confirmed" : "Corrected"}: {fieldTitle(done)}.{" "}
            {needsReview > 0 && selected && selected.id !== done.id ? `Next: ${fieldTitle(selected)}.` : ""}
            {needsReview === 0 ? "Every field of this offer is reviewed." : ""}{" "}
            <Link href={`/audit?tender=${id}`} className="underline">
              Audit log
            </Link>
          </span>
        )}
      </p>

      <Disagreements
        agencyName={review.agencyName}
        suggestions={disagreements}
        actionFor={(s) => decideFlagSuggestionAction.bind(null, { tenderId: id, offerId, suggestionId: s.id })}
        fieldHref={(fieldId) => link(`${base}?show=all&field=${fieldId}`)}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_minmax(0,1fr)]">
        <nav aria-label="Fields" className="space-y-2">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Which fields to list">
            {(["open", "legal", "all"] as const).map((s) => (
              <Link
                key={s}
                href={link(`${base}?show=${s}${selected ? `&field=${selected.id}` : ""}`)}
                aria-current={show === s ? "page" : undefined}
                className={`btn ${show === s ? "btn-primary" : "btn-secondary"}`}
              >
                {s === "open" ? `Needs review (${needsReview})` : s === "legal" ? `Needs Legal review (${forLegal.length})` : `All fields (${fields.length})`}
              </Link>
            ))}
          </div>
          <ul className="card max-h-72 divide-y divide-line overflow-y-auto text-sm lg:max-h-[70vh]">
            {listed.map((f) => (
              <li key={f.id} data-scope={scopeOf(f) ?? undefined}>
                <Link
                  href={link(`${base}?show=${show}&field=${f.id}`)}
                  aria-current={f.id === selected?.id ? "true" : undefined}
                  className={`block px-3 py-2 hover:bg-subtle ${f.id === selected?.id ? "bg-subtle shadow-[inset_3px_0_0_var(--color-carbon)]" : ""}`}
                >
                  <span className="block font-medium">
                    {fieldTitle(f)}
                    {groupMark(f)}
                  </span>
                  <span className="line-clamp-2 text-xs text-muted">{describeFieldValue(f.fieldKey, f.value)}</span>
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
          <section aria-labelledby="field-heading" className="card space-y-4 p-5">
            <h2 id="field-heading" className="text-base font-extrabold">
              {fieldTitle(selected)}
              {groupMark(selected)}
            </h2>
            <p className="text-lg font-extrabold">{describeFieldValue(selected.fieldKey, selected.value)}</p>
            <BenchmarkBadges badges={benchmarks.get(selected.id)} />
            <div className="flex flex-wrap gap-1">
              <VerificationPill verification={selected.verification} />
              <ReviewPill field={selected} />
            </div>
            {selected.verification === "not_stated" && selected.value === null && (
              <Link href={`${link(`/tenders/${id}?view=clarifications&ask=${selected.id}`)}#ask-bidder`} className="block text-sm font-medium underline">
                Ask {review.agencyName} to state it (clarification)
              </Link>
            )}
            {flagsOf(selected).map((flag) => (
              <div key={flag.key} className="space-y-2 rounded-control bg-warn-bg/40 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <FlagBadge flag={flag} />
                  <LegalReviewPill review={flag.review} />
                </div>
                <p className="text-sm">{flag.detail}</p>
                {flag.review?.note && <p className="text-xs text-muted">Note: {flag.review.note}</p>}
                <LegalReviewForm
                  label={`${review.agencyName}: ${flag.detail}`}
                  canMarkReviewed={isLegal}
                  action={updateReviewStatus.bind(null, { tenderId: id, offerId, subjectType: "flag", subjectKey: flag.key })}
                />
              </div>
            ))}
            <SourceQuote quote={selected.sourceQuote} location={selected.sourceLocation} />
            {selected.sourceLocation && !viewerBlinded && (
              <a href={`#${anchor(selected.sourceLocation)}`} className="text-xs font-medium underline">
                Show the passage in the document
              </a>
            )}
            {selected.verification === "unverified" && (
              <p className="rounded-control bg-warn-bg px-3 py-2 text-sm text-warn-fg">
                The quote returned with this value does not appear in the document. Read the document and correct the value with a reason.
              </p>
            )}
            {selected.reviewStatus === "corrected" && (
              <dl className="space-y-1 text-sm">
                <div>
                  <dt className="inline text-muted">Extracted value: </dt>
                  <dd className="inline">{describeFieldValue(selected.fieldKey, selected.extractedValue)}</dd>
                </div>
                <div>
                  <dt className="inline text-muted">Reason: </dt>
                  <dd className="inline">{selected.correctionReason}</dd>
                </div>
              </dl>
            )}

            {selected.reviewStatus === "pending" && (
              <ConfirmForm
                key={`confirm-${selected.id}`}
                action={confirmField.bind(null, target)}
                label={selected.verification === "not_stated" ? "Confirm: not stated in the offer" : "Confirm as extracted"}
                blockedReason={
                  costLocked ? COST_FIELD_LOCK_REASON : selected.verification === "unverified" ? "Cannot be confirmed as extracted: the quote is not in the document." : null
                }
              />
            )}
            <details className="rounded-card border border-line p-3" open={selected.verification === "unverified"}>
              <summary className="cursor-pointer text-sm font-medium">Correct this value</summary>
              <div className="mt-3 space-y-2">
                {costLocked && <p className="text-xs text-muted">{COST_FIELD_LOCK_REASON}</p>}
                <fieldset disabled={costLocked} className="disabled:opacity-60">
                  <legend className="sr-only">Correction</legend>
                  <CorrectionForm
                    key={`correct-${selected.id}`}
                    action={correctField.bind(null, target)}
                    kind={fieldFormKind(selected.fieldKey)}
                    defaults={fieldFormDefaults(selected.fieldKey, selected.value)}
                    currency={selected.countryCode ? countryCurrency(selected.countryCode) : "EUR"}
                  />
                </fieldset>
              </div>
            </details>
            <section id="comments" aria-labelledby="comments-heading" className="space-y-3 border-t border-line pt-4">
              <h3 id="comments-heading" className="text-sm font-extrabold">
                Comments for procurement ({comments.length})
              </h3>
              {comments.length > 0 && (
                <ul className="space-y-2">
                  {comments.map((c) => (
                    <li key={c.id} className="rounded-control bg-subtle p-3 text-sm">
                      <p>{c.text}</p>
                      <p className="mt-1 text-xs text-muted">
                        {c.authorName}, {when.format(c.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <CommentForm key={`comment-${selected.id}`} action={commentOnField.bind(null, target)} />
            </section>
          </section>
        )}

        <div className="lg:col-span-2 xl:col-span-1">
          <ScopeBlock scope="offer" active={inView !== null}>
            {viewerBlinded ? (
              <p className="text-sm text-muted">The offer document is hidden during blind scoring.</p>
            ) : review.document ? (
              <DocumentPanel fileName={review.document.fileName} blocks={review.document.blocks} field={selected} />
            ) : (
              <p className="text-sm text-muted">No document text stored for this offer.</p>
            )}
          </ScopeBlock>
        </div>
      </div>
    </div>
  );
}
