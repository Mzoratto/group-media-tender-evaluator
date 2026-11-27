"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/db/queries/users";
import { USER_COOKIE } from "@/lib/current-user";

/**
 * Role switcher: only seeded user ids are accepted; anything else is ignored. Returns to the page the switch
 * came from, which the form sends without `?country=` (D42); only same-site paths are followed.
 */
export async function switchUser(formData: FormData): Promise<void> {
  const id = String(formData.get("userId") ?? "");
  const user = await getUser(id);
  if (!user) return;
  (await cookies()).set(USER_COOKIE, user.id, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  const returnTo = String(formData.get("returnTo") ?? "");
  if (returnTo.startsWith("/") && !returnTo.startsWith("//") && !returnTo.startsWith("/\\")) redirect(returnTo);
}
