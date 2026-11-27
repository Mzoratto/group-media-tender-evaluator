"use server";

import { revalidatePath } from "next/cache";
import { setReviewStatus, type ReviewStatus } from "@/db/mutations/compliance";
import { REVIEW_STATUS_LABELS } from "@/domain/compliance-copy";
import { parseReviewNote } from "@/domain/edit-rules";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

export type ReviewTarget = { tenderId: string; offerId: string; subjectType: "flag" | "checklist_item"; subjectKey: string };

const isStatus = (v: unknown): v is ReviewStatus => v === "needs_legal_review" || v === "reviewed_by_legal";

/** Used on the compliance page and on the field review screen. */
export async function updateReviewStatus(target: ReviewTarget, _prev: FormState, formData: FormData): Promise<FormState> {
  const status = formData.get("status");
  if (!isStatus(status)) return { status: "error", message: "Choose a review status." };
  const note = parseReviewNote(String(formData.get("note") ?? ""));
  if (!note.ok) return { status: "error", errors: { note: note.error }, values: submitted(formData, ["note"]) };
  const user = await getCurrentUser();
  try {
    const { changed } = await setReviewStatus({ ...target, status, note: note.value }, { id: user.id, name: user.name, role: user.role });
    revalidatePath(`/tenders/${target.tenderId}`, "layout");
    return changed ? { status: "saved", message: `${REVIEW_STATUS_LABELS[status]}, saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Could not save.", values: submitted(formData, ["note"]) };
  }
}
