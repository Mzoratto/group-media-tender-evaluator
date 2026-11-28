"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addFieldComment, confirmOfferField, correctOfferField } from "@/db/mutations/offer-fields";
import { getOfferReview } from "@/db/queries/offers";
import { countryCurrency } from "@/domain/countries";
import { parseCorrection } from "@/domain/field-input";
import { getCurrentUser } from "@/lib/current-user";
import type { FormState } from "@/lib/form-state";
import { nextFieldToReview } from "@/lib/review-order";

/** `country`: the page's country view (D40): the next field is picked among its fields, and the redirect keeps it. */
type Target = { tenderId: string; offerId: string; fieldId: string; show: "open" | "all" | "legal"; country: string | null; countryParam: string | null };

/** After a review step, open the next field that needs review (D23), or stay when none is left. */
async function advance(t: Target, result: "confirmed" | "corrected"): Promise<never> {
  revalidatePath(`/tenders/${t.tenderId}`, "layout");
  const review = await getOfferReview(t.tenderId, t.offerId);
  const fields = (review?.fields ?? []).filter((f) => !t.country || f.countryCode === null || f.countryCode === t.country);
  const next = review ? nextFieldToReview(fields, t.fieldId) : null;
  const params = new URLSearchParams({ field: next ?? t.fieldId, show: next ? t.show : "all", done: t.fieldId, result });
  if (t.countryParam) params.set("country", t.countryParam);
  redirect(`/tenders/${t.tenderId}/offers/${t.offerId}?${params.toString()}`);
}

export async function confirmField(t: Target): Promise<FormState> {
  const user = await getCurrentUser();
  try {
    await confirmOfferField(t.fieldId, { id: user.id, name: user.name, role: user.role });
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "The field could not be confirmed." };
  }
  return advance(t, "confirmed");
}

export async function correctField(t: Target, _prev: FormState, formData: FormData): Promise<FormState> {
  const review = await getOfferReview(t.tenderId, t.offerId);
  const field = review?.fields.find((f) => f.id === t.fieldId);
  if (!field) return { status: "error", message: "This field no longer exists." };

  const input: Record<string, string> = {};
  for (const [name, value] of formData.entries()) if (typeof value === "string") input[name] = value;
  const parsed = parseCorrection(field.fieldKey, input, { currency: field.countryCode ? countryCurrency(field.countryCode) : "EUR" });
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: input };

  const user = await getCurrentUser();
  try {
    await correctOfferField(t.fieldId, parsed.value, { id: user.id, name: user.name, role: user.role });
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "The correction could not be saved.", values: input };
  }
  return advance(t, "corrected");
}

/** A comment for procurement on the field (any role); stays on the field and in the audit log. */
export async function commentOnField(t: Target, _prev: FormState, formData: FormData): Promise<FormState> {
  const text = String(formData.get("comment") ?? "");
  const user = await getCurrentUser();
  try {
    await addFieldComment(t.fieldId, text, { id: user.id, name: user.name, role: user.role });
  } catch (error) {
    return { status: "error", errors: { comment: error instanceof Error ? error.message : "The comment could not be saved." }, values: { comment: text } };
  }
  revalidatePath(`/tenders/${t.tenderId}/offers/${t.offerId}`);
  return { status: "saved", message: `Comment saved as ${user.name}.` };
}
