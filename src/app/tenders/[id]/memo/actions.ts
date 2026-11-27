"use server";

import { revalidatePath } from "next/cache";
import { approveMemo } from "@/db/mutations/memo";
import { proposeOption } from "@/db/mutations/memo-proposal";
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

export async function propose(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const optionId = String(formData.get("option") ?? "");
  const reasons = String(formData.get("reasons") ?? "");
  const errors: Record<string, string> = {};
  if (!optionId) errors.option = "Choose the option you propose.";
  if (reasons.trim().length < 10 || reasons.trim().length > 3000) errors.reasons = "Give the reasons in 10 to 3000 characters.";
  if (Object.keys(errors).length > 0) return { status: "error", errors, values: submitted(formData, ["option", "reasons"]) };
  const user = await getCurrentUser();
  try {
    const { changed } = await proposeOption({ tenderId, optionId, reasons }, { id: user.id, name: user.name, role: user.role });
    revalidatePath(`/tenders/${tenderId}`, "layout");
    return changed ? { status: "saved", message: `Proposal saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Could not save.", values: submitted(formData, ["option", "reasons"]) };
  }
}
