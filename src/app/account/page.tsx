import Link from "next/link";
import { connection } from "next/server";
import { COUNTRIES } from "@/domain/countries";
import { getCurrentUser } from "@/lib/current-user";
import { saveHomeCountry } from "./actions";

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  await connection();
  const [user, query] = await Promise.all([getCurrentUser(), searchParams]);
  const result = query.result === "saved" ? "Saved. Tenders now open in this country view." : query.result === "unchanged" ? "No change." : null;

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Acting as {user.name}, {user.title}. Chosen in the role switcher; a demo convenience, not access control.
        </p>
      </div>
      <form action={saveHomeCountry} className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="space-y-1">
          <label htmlFor="home-country" className="block text-sm font-medium">
            Home country
          </label>
          <select id="home-country" name="homeCountry" defaultValue={user.homeCountry ?? ""} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
            <option value="">None (group role: tenders open in all countries)</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-600">
            Tenders open in this country&apos;s view unless a link chooses another. Changes are recorded in the{" "}
            <Link href="/audit?entity=user" className="underline">
              audit log
            </Link>
            .
          </p>
        </div>
        <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
          Save home country
        </button>
        {result && (
          <p role="status" className="text-sm text-slate-700">
            {result}
          </p>
        )}
      </form>
    </div>
  );
}
