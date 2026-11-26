import Link from "next/link";

export default function TenderNotFound() {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
      <p className="font-medium">Tender not found</p>
      <p className="mt-1 text-sm text-slate-600">It may have been removed, or the link is incomplete.</p>
      <Link href="/tenders" className="mt-4 inline-block text-sm font-medium underline">
        Back to tenders
      </Link>
    </div>
  );
}
