import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/** `homeCountry`: D42, null for group users. */
export type AppUser = { id: string; name: string; title: string; role: string; canApprove: boolean; homeCountry: string | null };

const columns = { id: users.id, name: users.name, title: users.title, role: users.role, canApprove: users.canApprove, homeCountry: users.homeCountry };

export async function listUsers(): Promise<AppUser[]> {
  return db.select(columns).from(users).orderBy(desc(users.isDefault), asc(users.name));
}

export async function getUser(id: string): Promise<AppUser | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select(columns).from(users).where(eq(users.id, id));
  return row ?? null;
}

export async function getDefaultUser(): Promise<AppUser> {
  const [row] = await db.select(columns).from(users).where(eq(users.isDefault, true)).limit(1);
  if (!row) throw new Error("No default user: run npm run db:seed");
  return row;
}
