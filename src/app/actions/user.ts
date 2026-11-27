"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getUser } from "@/db/queries/users";
import { USER_COOKIE } from "@/lib/current-user";

/** Role switcher: only seeded user ids are accepted; anything else is ignored. */
export async function switchUser(formData: FormData): Promise<void> {
  const id = String(formData.get("userId") ?? "");
  const user = await getUser(id);
  if (!user) return;
  (await cookies()).set(USER_COOKIE, user.id, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}
