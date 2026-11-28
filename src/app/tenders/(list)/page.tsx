import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getStartTenderId } from "@/db/queries/shell";

/** Active tenders (D48): opens the first active non-sample tender; the tender switcher sits at the top of every tender. */
export default async function TendersPage() {
  await connection();
  const id = await getStartTenderId();
  if (id) redirect(`/tenders/${id}`);
  return (
    <div className="card p-8 text-center">
      <p className="font-bold">No tenders yet</p>
      <p className="mt-1 text-sm text-muted">
        Load the demo data with <code className="rounded bg-subtle px-1">npm run db:seed</code>, or{" "}
        <Link href="/tenders/new" className="underline">
          set up a new tender
        </Link>
        .
      </p>
    </div>
  );
}
