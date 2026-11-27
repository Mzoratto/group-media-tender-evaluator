"use server";

import { revalidatePath } from "next/cache";
import { resolveSuggestion, submitScore } from "@/db/mutations/scoring";
import { setScoreTolerance } from "@/db/mutations/tender-settings";
import { parseScore, parseScoreTolerance } from "@/domain/edit-rules";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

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
