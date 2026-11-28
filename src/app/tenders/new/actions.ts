"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createTender } from "@/db/mutations/tender-setup";
import { readTenderForm, validateTenderInput } from "@/domain/tender-input";
import { getCurrentUser } from "@/lib/current-user";
import type { ConfirmableFormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

/** New tender (slice 08): validated in full; on success, opens its setup page with what to do next. */
export async function createTenderAction(_prev: ConfirmableFormState, formData: FormData): Promise<ConfirmableFormState> {
  const today = todayInPrague();
  const parsed = validateTenderInput(readTenderForm(formData), today);
  if (!parsed.ok) return { status: "error", errors: parsed.errors };
  const user = await getCurrentUser();
  const outcome = await createTender(parsed.value, { id: user.id, name: user.name }, today);
  if (!outcome.ok) return "errors" in outcome ? { status: "error", errors: outcome.errors } : { status: "error", message: "Nothing was saved." };
  revalidatePath("/", "layout");
  redirect(`/tenders/${outcome.tenderId}/setup?created=1`);
}
