"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * One sidebar (D48): fixed on the left from `lg` up; below that a top bar whose menu button shows the same
 * sidebar beneath it. One copy of the navigation and the user switcher in the page. Without JavaScript the
 * sidebar stays visible on phones (the <noscript> rule).
 */
export function ShellFrame({ brand, topBarExtra, children }: { brand: React.ReactNode; topBarExtra: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // A navigation closes the phone menu.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // Escape closes the menu and puts the focus back on its button (it would otherwise sit on a hidden link).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="on-carbon bg-carbon text-on-carbon print:hidden lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0">
      <div className="flex items-center justify-between gap-3 px-4 py-3 lg:hidden">
        {brand}
        <div className="flex items-center gap-2">
          {topBarExtra}
          <button
            ref={button}
            type="button"
            className="btn bg-carbon-raised text-on-carbon"
            aria-expanded={open}
            aria-controls="sidebar"
            onClick={() => setOpen((o) => !o)}
          >
            Menu
          </button>
        </div>
      </div>
      <noscript>
        <style>{"#sidebar{display:flex}"}</style>
      </noscript>
      <aside id="sidebar" aria-label="Sidebar" className={`${open ? "flex" : "hidden"} h-full flex-col gap-5 px-4 pb-5 lg:flex lg:pt-5`}>
        <div className="hidden lg:block">{brand}</div>
        {children}
      </aside>
    </div>
  );
}
