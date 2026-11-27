import Link from "next/link";

export default function TenderNotFound() {
  return (
    <div className="card p-8 text-center">
      <p className="font-bold">Tender not found</p>
      <p className="mt-1 text-sm text-muted">It may have been removed, or the link is incomplete.</p>
      <Link href="/tenders" className="btn btn-secondary mt-4">
        Back to tenders
      </Link>
    </div>
  );
}
