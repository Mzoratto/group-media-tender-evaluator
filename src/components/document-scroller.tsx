"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Scrolls its own box (not the page) so the highlighted passage is in view when the selected field changes. */
export function DocumentScroller({ targetId, className, children }: { targetId: string | null; className: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = box.current;
    const target = targetId ? document.getElementById(targetId) : null;
    if (!container || !target) return;
    // Children are positioned relative to this box, so offsetTop is the distance from its top.
    container.scrollTop = target.offsetTop - 8;
  }, [targetId]);
  return (
    <div ref={box} className={`relative ${className}`} tabIndex={0} aria-label="Document text">
      {children}
    </div>
  );
}
