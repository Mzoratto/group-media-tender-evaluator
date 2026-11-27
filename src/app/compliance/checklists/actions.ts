"use server";

import { revalidatePath } from "next/cache";
import { addChecklistItem, editChecklistItem, setChecklistArchived } from "@/db/mutations/compliance";
import { COUNTRY_CODES } from "@/domain/countries";
import { parseChecklistText } from "@/domain/edit-rules";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

const TOPICS = ["gambling_advertising", "sponsorship"] as const;
type Topic = (typeof TOPICS)[number];

async function actor() {
  const user = await getCurrentUser();
  return { id: user.id, name: user.name, role: user.role };
}

function failure(error: unknown, formData?: FormData): FormState {
  return { status: "error", message: error instanceof Error ? error.message : "Could not save.", values: formData ? submitted(formData, ["text"]) : undefined };
}

export async function addItem(countryCode: string, topic: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(COUNTRY_CODES as readonly string[]).includes(countryCode) || !TOPICS.includes(topic as Topic)) return { status: "error", message: "Unknown country or topic." };
  const parsed = parseChecklistText(String(formData.get("text") ?? ""));
  if (!parsed.ok) return { status: "error", errors: { text: parsed.error }, values: submitted(formData, ["text"]) };
  try {
    const a = await actor();
    await addChecklistItem({ countryCode, topic: topic as Topic, text: parsed.value.text }, a);
    revalidatePath("/compliance/checklists");
    return { status: "saved", message: `Added as ${a.name}.` };
  } catch (error) {
    return failure(error, formData);
  }
}

export async function editItem(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseChecklistText(String(formData.get("text") ?? ""));
  if (!parsed.ok) return { status: "error", errors: { text: parsed.error }, values: submitted(formData, ["text"]) };
  try {
    const a = await actor();
    const { changed } = await editChecklistItem(id, parsed.value.text, a);
    revalidatePath("/compliance/checklists");
    return changed ? { status: "saved", message: `Saved as ${a.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return failure(error, formData);
  }
}

export async function archiveItem(id: string, archived: boolean): Promise<FormState> {
  try {
    const a = await actor();
    await setChecklistArchived(id, archived, a);
    revalidatePath("/compliance/checklists");
    return { status: "saved", message: archived ? "Archived." : "Restored." };
  } catch (error) {
    return failure(error);
  }
}
