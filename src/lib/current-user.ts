import { cookies } from "next/headers";
import { cache } from "react";
import { getDefaultUser, getUser, type AppUser } from "@/db/queries/users";

/** Cookie holding the id of the user picked in the role switcher. A demo convenience, not access control. */
export const USER_COOKIE = "gmte_user";

/** The acting user: the cookie's user if it is a seeded user, else the default user. Cached per request. */
export const getCurrentUser = cache(async (): Promise<AppUser> => {
  const id = (await cookies()).get(USER_COOKIE)?.value;
  return (id ? await getUser(id) : null) ?? (await getDefaultUser());
});
