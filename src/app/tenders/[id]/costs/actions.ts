"use server";

import { revalidatePath } from "next/cache";
import { setFxRate, setReferenceCpmOverride } from "@/db/mutations/tender-settings";
import { CHANNELS, CURRENCIES, type Channel, type Currency } from "@/domain/calc";
import { parseFxRate, parseReferenceCpm } from "@/domain/edit-rules";
import { getCurrentUser } from "@/lib/current-user";
import { submitted, type FormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

const isCurrency = (v: string): v is Currency => (CURRENCIES as readonly string[]).includes(v);
const isChannel = (v: string): v is Channel => (CHANNELS as readonly string[]).includes(v);

export async function updateFxRate(tenderId: string, currency: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isCurrency(currency) || currency === "EUR") return { status: "error", message: "This rate cannot be edited." };
  const parsed = parseFxRate(
    {
      rate: String(formData.get("rate") ?? ""),
      date: String(formData.get("date") ?? ""),
      source: String(formData.get("source") ?? ""),
    },
    todayInPrague(),
  );
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values: submitted(formData, ["rate", "date", "source"]) };
  const user = await getCurrentUser();
  const { changed } = await setFxRate(tenderId, currency, parsed.value, { id: user.id, name: user.name });
  revalidatePath(`/tenders/${tenderId}`, "layout");
  return changed ? { status: "saved", message: `Saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
}

/** Submitting with intent "clear" removes the override and restores the benchmark median. */
export async function updateReferenceCpm(
  tenderId: string,
  countryCode: string,
  channel: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!isChannel(channel)) return { status: "error", message: "Unknown channel." };
  let value: string | null = null;
  if (formData.get("intent") !== "clear") {
    const parsed = parseReferenceCpm(String(formData.get("cpm") ?? ""));
    if (!parsed.ok) return { status: "error", errors: { cpm: parsed.error }, values: submitted(formData, ["cpm"]) };
    value = parsed.value;
  }
  const user = await getCurrentUser();
  const { changed } = await setReferenceCpmOverride(tenderId, countryCode, channel, value, { id: user.id, name: user.name });
  revalidatePath(`/tenders/${tenderId}`, "layout");
  return changed ? { status: "saved", message: `Saved as ${user.name}.` } : { status: "unchanged", message: "No change." };
}
