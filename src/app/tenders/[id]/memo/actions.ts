"use server";

import { revalidatePath } from "next/cache";
import { approveMemo } from "@/db/mutations/memo";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

export async function approve(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const optionId = String(formData.get("option") ?? "");
  const comment = String(formData.get("comment") ?? "");
  const errors: Record<string, string> = {};
  if (!optionId) errors.option = "Choose the option you approve.";
  if (comment.trim().length < 10 || comment.trim().length > 1000) errors.comment = "Write a comment of 10 to 1000 characters.";
  if (Object.keys(errors).length > 0) return { status: "error", errors, values: submitted(formData, ["option", "comment"]) };
  const user = await getCurrentUser();
  try {
    await approveMemo({ tenderId, optionId, comment }, { id: user.id, name: user.name, canApprove: user.canApprove });
    revalidatePath(`/tenders/${tenderId}`, "layout");
    return { status: "saved", message: `Approved by ${user.name}.` };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Could not approve.", values: submitted(formData, ["option", "comment"]) };
  }
}
