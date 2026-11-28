"use server";

import { revalidatePath } from "next/cache";
import { updateTender } from "@/db/mutations/tender-setup";
import { countryName } from "@/domain/countries";
import { readTenderForm, validateTenderInput } from "@/domain/tender-input";
import { getCurrentUser } from "@/lib/current-user";
import type { ConfirmableFormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

/** Editing a tender's setup (slice 08): every change audited; removing a country with offer fields needs a confirmation. */
export async function updateTenderAction(tenderId: string, _prev: ConfirmableFormState, formData: FormData): Promise<ConfirmableFormState> {
  const today = todayInPrague();
  const parsed = validateTenderInput(readTenderForm(formData), today);
  if (!parsed.ok) return { status: "error", errors: parsed.errors };
  const user = await getCurrentUser();
  const outcome = await updateTender(tenderId, parsed.value, { id: user.id, name: user.name }, today, formData.get("confirmRemoval") === "yes");
  if (!outcome.ok) {
    if ("confirm" in outcome) {
      return {
        status: "error",
        message: `Confirm removing ${outcome.confirm.countries.map(countryName).join(", ")}, then save again.`,
        confirm: outcome.confirm,
      };
    }
    return { status: "error", errors: outcome.errors };
  }
  revalidatePath("/", "layout");
  if (outcome.changes === 0) return { status: "unchanged", message: "No change." };
  return { status: "saved", message: `Saved as ${user.name}: ${outcome.changes} ${outcome.changes === 1 ? "change" : "changes"}, each in the audit log.` };
}
