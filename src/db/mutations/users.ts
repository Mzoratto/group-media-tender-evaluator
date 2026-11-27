import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { users } from "@/db/schema";
import { COUNTRY_CODES } from "@/domain/countries";
import type { MutationResult } from "./tender-settings";

/** D42: a user's home country (null = none, as for group users). Audited as entity "user", field "home_country". */
export async function setHomeCountry(userId: string, homeCountry: string | null, actor: Actor): Promise<MutationResult> {
  if (homeCountry !== null && !(COUNTRY_CODES as readonly string[]).includes(homeCountry)) {
    throw new Error("Choose one of the group's countries, or none.");
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ homeCountry: users.homeCountry }).from(users).where(eq(users.id, userId)).for("update");
    if (!row) throw new Error("User not found");
    if (row.homeCountry === homeCountry) return { changed: false };
    await tx.update(users).set({ homeCountry }).where(eq(users.id, userId));
    await recordChanges(tx, actor, [
      { tenderId: null, entity: "user", entityId: userId, field: "home_country", oldValue: row.homeCountry, newValue: homeCountry },
    ]);
    return { changed: true };
  });
}
