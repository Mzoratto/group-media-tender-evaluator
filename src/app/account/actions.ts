"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setHomeCountry } from "@/db/mutations/users";
import { getCurrentUser } from "@/lib/current-user";

/** The acting user's home country (D42); "" clears it. Audited by setHomeCountry. */
export async function saveHomeCountry(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const value = String(formData.get("homeCountry") ?? "");
  const { changed } = await setHomeCountry(user.id, value === "" ? null : value, { id: user.id, name: user.name });
  revalidatePath("/", "layout");
  redirect(`/account?result=${changed ? "saved" : "unchanged"}`);
}
