"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createContract, setContractArchived, updateContract } from "@/db/mutations/contracts";
import { readContractForm, validateContractInput } from "@/domain/contracts";
import { COUNTRY_CODES } from "@/domain/countries";
import { explicitCountryParam, withCountry } from "@/lib/country-view";
import { getCurrentUser } from "@/lib/current-user";
import type { FormState } from "@/lib/form-state";
import { todayInPrague } from "@/lib/today";

// Contract tracker actions (slice 10): validated in full on the server; the procurement-role check is in the
// mutations, so no route around it exists.

async function actor() {
  const user = await getCurrentUser();
  return { id: user.id, name: user.name, role: user.role };
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Nothing was saved.");

/** `country`: the list's explicit country choice (bound by the page), so the redirect returns to the same view. */
export async function createContractAction(country: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateContractInput(readContractForm(formData), todayInPrague());
  if (!parsed.ok) return { status: "error", errors: parsed.errors };
  let id: string;
  try {
    ({ id } = await createContract(parsed.value, await actor()));
  } catch (error) {
    return { status: "error", message: message(error) };
  }
  // The sidebar count changes too.
  revalidatePath("/", "layout");
  redirect(withCountry(`/contracts?added=${id}`, explicitCountryParam(country, COUNTRY_CODES)));
}

export async function updateContractAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateContractInput(readContractForm(formData), todayInPrague());
  if (!parsed.ok) return { status: "error", errors: parsed.errors };
  try {
    const a = await actor();
    const { changed } = await updateContract(id, parsed.value, a);
    revalidatePath("/contracts");
    revalidatePath(`/contracts/${id}`);
    return changed ? { status: "saved", message: `Saved as ${a.name}.` } : { status: "unchanged", message: "No change." };
  } catch (error) {
    return { status: "error", message: message(error) };
  }
}

export async function setContractArchivedAction(id: string, archived: boolean, country: string | null): Promise<void> {
  await setContractArchived(id, archived, await actor());
  revalidatePath("/", "layout");
  const param = explicitCountryParam(country, COUNTRY_CODES);
  redirect(withCountry(archived ? `/contracts?archivedId=${id}` : `/contracts/${id}?restored=1`, param));
}
