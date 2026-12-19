// No hooks/browser APIs: intentionally NOT "use client" so server pages
// can render it; client importers still bundle it (same as button.tsx).
import type { ButtonHTMLAttributes, MouseEvent } from "react";
import { cn } from "@/lib/utils";

/**
 * Bound button (batch 43): a stepper/pagination button that becomes
 * native `disabled` while focused drops keyboard focus to <body> in
 * browsers, so the next Tab restarts at the page top. aria-disabled
 * keeps the button focusable (focus never drops), screen readers still
 * announce it as unavailable, and the click guard makes activation at
 * the bound a no-op. Callers keep their exact classes, swapping
 * `disabled:` variants for `aria-disabled:` ones.
 */
export function BoundButton({ atBound, onClick, className, type = "button", ...props }:
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled" | "aria-disabled"> & { atBound: boolean }) {
  return (
    <button
      type={type}
      aria-disabled={atBound || undefined}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        if (atBound) { e.preventDefault(); return; }
        onClick?.(e);
      }}
      className={cn("aria-disabled:cursor-not-allowed", className)}
      {...props}
    />
  );
}
