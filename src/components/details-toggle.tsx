"use client";

/** "Expand all" / "Collapse all" for the <details> sections inside the element with `targetId`. */
export function DetailsToggle({ targetId }: { targetId: string }) {
  const setAll = (open: boolean) => {
    document.getElementById(targetId)?.querySelectorAll("details").forEach((d) => {
      d.open = open;
    });
  };
  const button = "btn btn-secondary";
  return (
    <div className="flex gap-2 print:hidden">
      <button type="button" className={button} onClick={() => setAll(true)}>
        Expand all
      </button>
      <button type="button" className={button} onClick={() => setAll(false)}>
        Collapse all
      </button>
    </div>
  );
}
