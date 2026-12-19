"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Success/result panels replace the form whose submit button had focus;
 * without this, keyboard focus drops to <body> and the next Tab restarts
 * from the top of the page (batch42 focus-order audit). Mounting moves
 * focus to the panel itself (tabIndex -1, no visual change) so keyboard
 * and screen-reader users land on the result they just produced.
 */
export function FocusOnMount({ className, role, ariaLive, children }: {
  className?: string;
  role?: "status";
  ariaLive?: "polite";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: false }); }, []);
  return (
    <div ref={ref} tabIndex={-1} role={role} aria-live={ariaLive}
      className={`${className ?? ""} outline-none`}>
      {children}
    </div>
  );
}
