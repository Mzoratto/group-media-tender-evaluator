import Link from "next/link";
import { connection } from "next/server";
import { ContractForm } from "@/components/contract-form";
import { getCurrentUser } from "@/lib/current-user";
import { todayInPrague } from "@/lib/today";
import { createContractAction } from "../actions";

export default async function NewContractPage() {
  await connection();
  const [user, today] = [await getCurrentUser(), todayInPrague()];
  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-2">
        <Link href="/contracts" className="text-sm text-muted underline">
          ← All contracts
        </Link>
        <h1 className="text-3xl font-black tracking-tight">Add a contract</h1>
        <p className="text-sm text-muted">A signed contract to track: its notice deadline is the end date minus the notice period.</p>
      </div>
      <ContractForm
        mode="create"
        action={createContractAction}
        today={today}
        enabled={user.role === "procurement"}
        initial={{
          supplier: "",
          countryCode: "",
          category: "",
          annualValue: "",
          fxRate: "",
          fxDate: today,
          startDate: "",
          endDate: "",
          noticeDays: "",
          autoRenewal: false,
          renewalTermMonths: "12",
        }}
      />
    </div>
  );
}
