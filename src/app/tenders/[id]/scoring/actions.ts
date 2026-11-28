"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { liveLabel } from "@/db/mutations/create-offer";
import { recordLlmCalls } from "@/db/mutations/llm-calls";
import { lockScores, parseUnlockReason, requireMayScore, setBlindMode, unlockScores } from "@/db/mutations/blind-scoring";
import { resolveSuggestion, submitScore } from "@/db/mutations/scoring";
import { setScoreTolerance } from "@/db/mutations/tender-settings";
import { agencies, criteria, offerFields, offers, scoreSuggestions } from "@/db/schema";
import { parseScore, parseScoreTolerance } from "@/domain/edit-rules";
import { describeFieldValue } from "@/domain/field-display";
import { FIELD_LABELS } from "@/domain/offer-fields";
import { getLlmProvider, LiveModeOff, RateLimited, reserveLlmCalls } from "@/llm";
import { LlmProviderError, ModelNotAccepted } from "@/llm/anthropic";
import { metered, type LlmCall } from "@/llm/metered";
import type { SuggestInput } from "@/llm/provider";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

const fail = (error: unknown, formData: FormData): FormState => ({
  status: "error",
  message: error instanceof Error ? error.message : "Could not save.",
  values: submitted(formData, ["score", "comment"]),
});

export async function saveScore(target: { tenderId: string; offerId: string; criterionId: string }, _prev: FormState, formData: FormData): Promise<FormState> {
  const score = String(formData.get("score") ?? "");
  const comment = String(formData.get("comment") ?? "");
  const parsed = parseScore(score, comment);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: submitted(formData, ["score", "comment"]) };
  const user = await getCurrentUser();
  try {
    const { changed } = await submitScore({ ...target, score, comment }, { id: user.id, name: user.name, role: user.role });
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return changed ? { status: "saved", message: `Score saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return fail(error, formData);
  }
}

/** One form, two buttons: "accept" takes the suggested score, "change" takes the score chosen in the form. */
export async function settleSuggestion(
  target: { tenderId: string; suggestionId: string; suggestedScore: number },
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const mode = formData.get("mode") === "change" ? "change" : "accept";
  const score = mode === "accept" ? String(target.suggestedScore) : String(formData.get("score") ?? "");
  const comment = String(formData.get("comment") ?? "");
  const parsed = parseScore(score, comment);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: submitted(formData, ["score", "comment"]) };
  const user = await getCurrentUser();
  try {
    await resolveSuggestion({ tenderId: target.tenderId, suggestionId: target.suggestionId, mode, score, comment }, { id: user.id, name: user.name, role: user.role });
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return { status: "saved", message: mode === "accept" ? `Accepted as ${user.name}.` : `Changed to ${parsed.value.score} as ${user.name}.` };
  } catch (error) {
    return fail(error, formData);
  }
}

export async function updateScoreTolerance(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseScoreTolerance(String(formData.get("tolerance") ?? ""));
  if (!parsed.ok) return { status: "error", errors: { tolerance: parsed.error }, values: submitted(formData, ["tolerance"]) };
  const user = await getCurrentUser();
  const { changed } = await setScoreTolerance(tenderId, parsed.value, { id: user.id, name: user.name });
  revalidatePath(`/tenders/${tenderId}`, "layout");
  return changed ? { status: "saved", message: `Saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
}

const roleActor = async () => {
  const user = await getCurrentUser();
  return { id: user.id, name: user.name, role: user.role };
};
const failed = (error: unknown): FormState => ({ status: "error", message: error instanceof Error ? error.message : "Nothing was saved." });

/** DS3 (D53): blind scoring on or off, by procurement; audited in the mutation. Bound, then given to useActionState as is. */
export async function changeBlindMode(tenderId: string, on: boolean): Promise<FormState> {
  try {
    const actor = await roleActor();
    const { changed } = await setBlindMode(tenderId, on, actor);
    revalidatePath(`/tenders/${tenderId}`, "layout");
    return changed ? { status: "saved", message: `Blind scoring ${on ? "on" : "off"}, as ${actor.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return failed(error);
  }
}

/** DS3 (D54): procurement locks the quality scores; audited in the mutation. */
export async function lockQualityScores(tenderId: string): Promise<FormState> {
  try {
    const actor = await roleActor();
    const { changed } = await lockScores(tenderId, actor);
    revalidatePath(`/tenders/${tenderId}`, "layout");
    return changed ? { status: "saved", message: `Scores locked as ${actor.name}.` } : { status: "unchanged", message: "Already locked." };
  } catch (error) {
    return failed(error);
  }
}

/** DS3 (D54): unlocking needs a reason, which the audit log keeps. */
export async function unlockQualityScores(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const reason = String(formData.get("reason") ?? "");
  const parsed = parseUnlockReason(reason);
  if (!parsed.ok) return { status: "error", errors: { reason: parsed.error }, values: submitted(formData, ["reason"]) };
  try {
    const actor = await roleActor();
    const { changed } = await unlockScores(tenderId, parsed.value, actor);
    revalidatePath(`/tenders/${tenderId}`, "layout");
    return changed ? { status: "saved", message: `Scores unlocked as ${actor.name}.` } : { status: "unchanged", message: "Already open." };
  } catch (error) {
    return { ...failed(error), values: submitted(formData, ["reason"]) };
  }
}

/** What the model may see for a suggestion: the criterion and the agency's reviewed fields with their quotes. */
async function suggestionContext(target: { tenderId: string; offerId: string; criterionId: string }): Promise<SuggestInput> {
  const [[criterion], [offer], [pending]] = await Promise.all([
    db
      .select({ name: criteria.name, description: criteria.description, method: criteria.method })
      .from(criteria)
      .where(and(eq(criteria.id, target.criterionId), eq(criteria.tenderId, target.tenderId))),
    db
      .select({ agencyName: agencies.name })
      .from(offers)
      .innerJoin(agencies, eq(agencies.id, offers.agencyId))
      .where(and(eq(offers.id, target.offerId), eq(offers.tenderId, target.tenderId))),
    db
      .select({ id: scoreSuggestions.id })
      .from(scoreSuggestions)
      .where(and(eq(scoreSuggestions.offerId, target.offerId), eq(scoreSuggestions.criterionId, target.criterionId), eq(scoreSuggestions.status, "pending"))),
  ]);
  if (!criterion || criterion.method !== "hand_scored") throw new Error("Suggestions are only for criteria people score.");
  if (!offer) throw new Error("This offer is not part of this tender.");
  if (pending) throw new Error("A suggestion is already waiting for this agency and criterion.");
  // Confirmed or corrected fields only (a person has checked them); pending model output is never passed on.
  const fields = await db
    .select()
    .from(offerFields)
    .where(and(eq(offerFields.offerId, target.offerId), inArray(offerFields.reviewStatus, ["confirmed", "corrected"])));
  if (fields.length === 0) throw new Error("No reviewed fields yet: confirm this offer's fields before asking for a suggestion.");
  return {
    criterion: { name: criterion.name, description: criterion.description },
    agencyName: offer.agencyName,
    fields: fields.map((f) => ({
      label: FIELD_LABELS[f.fieldKey] ?? f.fieldKey,
      country: f.countryCode,
      value: describeFieldValue(f.fieldKey, f.value),
      quote: f.sourceQuote,
    })),
  };
}

/**
 * Live "Suggest score" (slice 09): one LLM call; the result is a pending suggestion that counts only once a person
 * settles it. Bound to its target; the form sends nothing else, so the form state and data arguments are not read.
 */
export async function suggestScore(target: { tenderId: string; offerId: string; criterionId: string }): Promise<FormState> {
  const calls: LlmCall[] = [];
  let recorded = false;
  let user: { id: string } | null = null;
  try {
    const current = await getCurrentUser();
    user = current;
    const actor = { id: current.id, name: current.name, role: current.role };
    // The lock and the blind rule, checked before the model call (no call wasted) and again where the result is saved.
    await db.transaction((tx) => requireMayScore(tx, target, actor));
    const provider = metered(getLlmProvider(), (call) => calls.push(call));
    const input = await suggestionContext(target);
    reserveLlmCalls(1);
    const { output, model } = await provider.suggestScore(input);
    await db.transaction(async (tx) => {
      await requireMayScore(tx, target, actor);
      await tx.insert(scoreSuggestions).values({
        tenderId: target.tenderId,
        offerId: target.offerId,
        criterionId: target.criterionId,
        suggestedScore: output.score,
        reasoning: output.reasoning,
        sourceLabel: liveLabel(model, todayInPrague()),
        model,
        status: "pending",
      });
      await recordLlmCalls({ tenderId: target.tenderId, offerId: target.offerId, userId: user?.id ?? null }, calls, tx);
    });
    recorded = true;
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return { status: "saved", message: `Suggestion from ${model} added; it does not count until a person accepts or changes it.` };
  } catch (error) {
    // A call that used tokens but whose result was not saved is still recorded.
    if (!recorded) {
      await recordLlmCalls({ tenderId: target.tenderId, offerId: target.offerId, userId: user?.id ?? null }, calls).catch((e: unknown) =>
        console.error("recording LLM usage failed:", e instanceof Error ? e.name : typeof e),
      );
    }
    if (error instanceof ModelNotAccepted) return { status: "error", message: `Model not accepted: ${error.message}. Check LLM_MODEL.` };
    if (error instanceof LlmProviderError || error instanceof RateLimited || error instanceof LiveModeOff) return { status: "error", message: error.message };
    if (error instanceof Error && error.name === "Error" && !error.cause) return { status: "error", message: error.message };
    console.error("score suggestion failed:", error instanceof Error ? error.name : typeof error);
    return { status: "error", message: "The suggestion could not be made; nothing was saved." };
  }
}
