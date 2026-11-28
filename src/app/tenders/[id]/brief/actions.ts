"use server";

import { revalidatePath } from "next/cache";
import { generateBrief, saveBrief } from "@/db/mutations/brief";
import { parseBriefMarkdown } from "@/domain/edit-rules";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

/** D9: the draft from the fixed template. Replacing a draft the buyer edited needs the "replace" box ticked. */
export async function generateBriefAction(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const result = await generateBrief(tenderId, { id: user.id, name: user.name }, formData.get("overwrite") === "yes");
  if (!result.ok) return { status: "error", errors: { overwrite: "You edited this draft. Tick the box to replace your edits with a new draft." } };
  revalidatePath(`/tenders/${tenderId}/brief`);
  return { status: "saved", message: `Draft generated as ${user.name}.` };
}

export async function saveBriefAction(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseBriefMarkdown(String(formData.get("markdown") ?? ""));
  if (!parsed.ok) return { status: "error", errors: { markdown: parsed.error }, values: submitted(formData, ["markdown"]) };
  const user = await getCurrentUser();
  const { changed } = await saveBrief(tenderId, parsed.value, { id: user.id, name: user.name });
  revalidatePath(`/tenders/${tenderId}/brief`);
  return changed ? { status: "saved", message: `Saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
}
