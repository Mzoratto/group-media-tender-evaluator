"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { OpenRoundState } from "@/components/negotiation-forms";
import { confirmRevision, logRevision, openRound, recordReply, rejectRevision } from "@/db/mutations/negotiation";
import { getOfferReview } from "@/db/queries/offers";
import { countryCurrency } from "@/domain/countries";
import { parseCorrection } from "@/domain/field-input";
import { parseReplyDate, parseRejectNote, parseRoundRequest, parseSource } from "@/domain/negotiation";
import { withCountry } from "@/lib/country-view";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

type Page = { tenderId: string; countryParam: string | null };

const message = (error: unknown, fallback: string): string => (error instanceof Error ? error.message : fallback);

async function actor() {
  const user = await getCurrentUser();
  return { id: user.id, name: user.name, role: user.role };
}

export async function openRoundAction(t: Page & { offerId: string }, _prev: OpenRoundState, formData: FormData): Promise<OpenRoundState> {
  const values = submitted(formData, ["requestText", "requestedOn"]);
  const parsed = parseRoundRequest({ requestText: values.requestText, requestedOn: values.requestedOn }, todayInPrague());
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const as = await actor();
  try {
    const result = await openRound(t.offerId, parsed.value, as);
    if (!result.ok) return { status: "error", message: "Not saved.", blocked: result.blocked, values };
    revalidatePath(`/tenders/${t.tenderId}`, "layout");
    return { status: "saved", message: `Round ${result.roundNo} saved as ${as.name}.` };
  } catch (error) {
    return { status: "error", message: message(error, "The round could not be saved."), values };
  }
}

export async function recordReplyAction(t: Page & { roundId: string }, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = submitted(formData, ["receivedOn", "requestedOn"]);
  const date = parseReplyDate(values.receivedOn, values.requestedOn, todayInPrague());
  if (!date.ok) return { status: "error", errors: date.errors, values };
  const as = await actor();
  try {
    const { changed } = await recordReply(t.roundId, date.value, as);
    revalidatePath(`/tenders/${t.tenderId}`, "layout");
    return changed ? { status: "saved", message: `Reply recorded as ${as.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return { status: "error", message: message(error, "The reply could not be saved."), values };
  }
}

export async function logRevisionAction(t: Page & { offerId: string }, _prev: FormState, formData: FormData): Promise<FormState> {
  const input: Record<string, string> = {};
  for (const [name, value] of formData.entries()) if (typeof value === "string") input[name] = value;
  const review = await getOfferReview(t.tenderId, t.offerId);
  const field = review?.fields.find((f) => f.id === input.fieldId);
  if (!field) return { status: "error", message: "Choose a field of this offer.", values: input };

  // The correction form's value editors and parser; the source label stands in for the correction's reason.
  const parsed = parseCorrection(field.fieldKey, { ...input, notStated: undefined, reason: input.sourceLabel }, {
    currency: field.countryCode ? countryCurrency(field.countryCode) : "EUR",
  });
  const source = parseSource({ sourceKind: input.sourceKind ?? "", sourceLabel: input.sourceLabel ?? "" });
  const errors = { ...(parsed.ok ? {} : parsed.errors), ...(source.ok ? {} : source.errors) };
  delete errors.reason;
  if (!parsed.ok || !source.ok || Object.keys(errors).length > 0) return { status: "error", errors, values: input };

  const [kind, id] = (input.origin ?? "").split(":");
  if (!id || (kind !== "round" && kind !== "clarification")) return { status: "error", message: "Choose the round or clarification the figure comes from.", values: input };
  const as = await actor();
  try {
    await logRevision(
      {
        origin: kind === "round" ? { roundId: id } : { clarificationId: id },
        offerFieldId: field.id,
        value: parsed.value.value,
        ...source.value,
      },
      as,
    );
  } catch (error) {
    return { status: "error", message: message(error, "The revised figure could not be saved."), values: input };
  }
  revalidatePath(`/tenders/${t.tenderId}`, "layout");
  // Opened from a clarification: back to the plain page, so the form no longer points at that reply.
  if (kind === "clarification") redirect(withCountry(`/tenders/${t.tenderId}/negotiation`, t.countryParam) + `#offer-${t.offerId}`);
  return { status: "saved", message: `Revised figure logged as ${as.name}. It waits for a person's confirmation.` };
}

export async function confirmRevisionAction(t: Page & { revisionId: string }): Promise<FormState> {
  const as = await actor();
  try {
    await confirmRevision(t.revisionId, as);
  } catch (error) {
    return { status: "error", message: message(error, "The revised figure could not be confirmed.") };
  }
  revalidatePath(`/tenders/${t.tenderId}`, "layout");
  return { status: "saved", message: `Confirmed as ${as.name}.` };
}

export async function rejectRevisionAction(t: Page & { revisionId: string }, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = submitted(formData, ["note"]);
  const note = parseRejectNote(values.note);
  if (!note.ok) return { status: "error", errors: note.errors, values };
  const as = await actor();
  try {
    await rejectRevision(t.revisionId, note.value, as);
  } catch (error) {
    return { status: "error", message: message(error, "The revised figure could not be rejected."), values };
  }
  revalidatePath(`/tenders/${t.tenderId}`, "layout");
  return { status: "saved", message: `Rejected as ${as.name}.` };
}
