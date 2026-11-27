"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useRef } from "react";
import { switchUser } from "@/app/actions/user";
import type { AppUser } from "@/db/queries/users";

/**
 * Picks the named user whose name the audit log and approvals record. Works without JS via the button.
 * After a switch the page reloads without `?country=`, so the new user's default country view applies (D42).
 */
export function RoleSwitcher({ users, currentId }: { users: AppUser[]; currentId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  params.delete("country");
  const returnTo = `${pathname}${params.size > 0 ? `?${params.toString()}` : ""}`;
  return (
    <form ref={form} action={switchUser} className="flex min-w-0 max-w-full items-center gap-2 text-xs">
      <input type="hidden" name="returnTo" value={returnTo} />
      <label htmlFor="role-switcher" className="shrink-0 text-slate-600">
        Acting as
      </label>
      <select
        id="role-switcher"
        name="userId"
        defaultValue={currentId}
        onChange={() => form.current?.requestSubmit()}
        className="min-w-0 max-w-[13rem] truncate rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 sm:max-w-xs"
      >
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} · {u.title}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-100">
        Switch
      </button>
    </form>
  );
}
