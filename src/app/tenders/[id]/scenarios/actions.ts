"use server";

import { revalidatePath } from "next/cache";
import { setCoordinationCost, setScenarioPercentages } from "@/db/mutations/tender-settings";
import { parseCoordinationCost, parseScenarioPercentages } from "@/domain/edit-rules";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";

export async function updateCoordinationCost(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseCoordinationCost(String(formData.get("coordinationCost") ?? ""));
  if (!parsed.ok) {
    return { status: "error", errors: { coordinationCost: parsed.error }, values: submitted(formData, ["coordinationCost"]) };
  }
  const user = await getCurrentUser();
  const { changed } = await setCoordinationCost(tenderId, parsed.value, { id: user.id, name: user.name });
  revalidatePath(`/tenders/${tenderId}`, "layout");
  return changed ? { status: "saved", message: `Saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
}

export async function updateScenarioPercentages(tenderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseScenarioPercentages(String(formData.get("low") ?? ""), String(formData.get("high") ?? ""));
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: submitted(formData, ["low", "high"]) };
  const user = await getCurrentUser();
  const { changed } = await setScenarioPercentages(tenderId, parsed.value, { id: user.id, name: user.name });
  revalidatePath(`/tenders/${tenderId}`, "layout");
  return changed ? { status: "saved", message: `Saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
}
