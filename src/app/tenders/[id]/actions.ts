"use server";

import { revalidatePath } from "next/cache";
import { addClarification, BidderTextBlockedError, recordAnswer } from "@/db/mutations/clarifications";
import { readClarificationForm, validateAnswer, validateClarification } from "@/domain/clarifications";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

// The workspace's clarifications log (slice 12). Validated in full on the server; role checks and the bidder-text
// check (D62) are in the mutations, so no route around them exists.

const QUESTION_FIELDS = ["kind", "offerId", "topic", "question", "askedOn", "fieldKey", "countryCode"];
const ANSWER_FIELDS = ["answer", "answeredOn"];

async function actor() {
  const user = await getCurrentUser();
  return { id: user.id, name: user.name, role: user.role };
}

/** A refused text keeps what was typed and lists each blocked part under the text box. */
function failure(error: unknown, formData: FormData, names: string[], textField: string): FormState {
  if (error instanceof BidderTextBlockedError) {
    return { status: "error", errors: { [textField]: error.message }, values: submitted(formData, names) };
  }
  return { status: "error", message: error instanceof Error ? error.message : "Nothing was saved.", values: submitted(formData, names) };
}

/** Adds a bidder question or a request to one bidder (the form's `kind`). */
export async function addClarificationAction(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateClarification(readClarificationForm(formData), todayInPrague());
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: submitted(formData, QUESTION_FIELDS) };
  const a = await actor();
  try {
    await addClarification({ ...parsed.value, tenderId }, a);
  } catch (error) {
    return failure(error, formData, QUESTION_FIELDS, "question");
  }
  revalidatePath(`/tenders/${tenderId}`, "layout");
  return {
    status: "saved",
    message: parsed.value.kind === "request_to_bidder" ? `Request logged as sent to that bidder only, as ${a.name}.` : `Question logged as ${a.name}.`,
  };
}

/** Records the answer to a bidder question, or the bidder's reply to a request. */
export async function answerClarificationAction(
  target: { tenderId: string; clarificationId: string; askedOn: string },
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = validateAnswer({ answer: String(formData.get("answer") ?? ""), answeredOn: String(formData.get("answeredOn") ?? "") }, target.askedOn, todayInPrague());
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: submitted(formData, ANSWER_FIELDS) };
  const a = await actor();
  try {
    await recordAnswer({ ...parsed.value, clarificationId: target.clarificationId }, a);
  } catch (error) {
    return failure(error, formData, ANSWER_FIELDS, "answer");
  }
  revalidatePath(`/tenders/${target.tenderId}`, "layout");
  return { status: "saved", message: `Saved as ${a.name}.` };
}
