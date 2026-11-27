/** The clarifications log (DS2 shell): heading and empty state only; the log itself comes with negotiation rounds. */
export function Clarifications({ reference }: { reference: string }) {
  return (
    <section aria-labelledby="clarifications-heading" className="card space-y-4 p-6">
      <div className="space-y-1 border-b border-line pb-4">
        <h2 id="clarifications-heading" className="text-lg font-black tracking-tight">
          Clarifications log ({reference})
        </h2>
        <p className="text-sm text-muted">Questions from bidders, and the answers sent to every bidder at the same time.</p>
      </div>
      <div className="rounded-control border border-dashed border-input-line bg-subtle p-6 text-center">
        <p className="font-bold">No clarifications logged yet</p>
        <p className="mt-1 text-sm text-muted">When a bidder asks a question, its answer goes to every bidder at once and is listed here with its date.</p>
      </div>
    </section>
  );
}
