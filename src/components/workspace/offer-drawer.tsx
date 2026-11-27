"use client";

import { createContext, use, useRef } from "react";

type DrawerApi = { open: (offerId: string, opener: HTMLElement) => void };
const DrawerContext = createContext<DrawerApi | null>(null);

/**
 * Read-only offer drawers for the workspace (DS2). One native modal <dialog> per offer, rendered on the server and
 * opened here: the page behind becomes inert, Escape closes it (the dialog's own cancel), and on every close the
 * focus goes back to the control that opened it.
 */
export function OfferDrawers({ drawers, children }: { drawers: { offerId: string; content: React.ReactNode }[]; children: React.ReactNode }) {
  const dialogs = useRef(new Map<string, HTMLDialogElement>());
  const opener = useRef<HTMLElement | null>(null);
  const api: DrawerApi = {
    open: (offerId, from) => {
      opener.current = from;
      dialogs.current.get(offerId)?.showModal();
    },
  };
  return (
    <DrawerContext value={api}>
      {children}
      {drawers.map((d) => (
        <dialog
          key={d.offerId}
          ref={(el) => {
            if (el) dialogs.current.set(d.offerId, el);
            else dialogs.current.delete(d.offerId);
          }}
          aria-labelledby={`drawer-${d.offerId}-title`}
          onClose={() => opener.current?.focus()}
          className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-xl overflow-y-auto bg-card p-0 text-ink backdrop:bg-carbon/60"
        >
          {d.content}
        </dialog>
      ))}
    </DrawerContext>
  );
}

/** Opens one offer's drawer; any number per offer (the bidder's name, the "Inspect offer" button). */
export function DrawerTrigger({ offerId, className, label, children }: { offerId: string; className?: string; label?: string; children: React.ReactNode }) {
  const api = use(DrawerContext);
  return (
    <button type="button" aria-haspopup="dialog" aria-label={label} className={className} onClick={(e) => api?.open(offerId, e.currentTarget)}>
      {children}
    </button>
  );
}

/** The drawer's Close button: closes its dialog (focus returns through the dialog's close event). */
export function DrawerClose({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={(e) => e.currentTarget.closest("dialog")?.close()}>
      Close
    </button>
  );
}
