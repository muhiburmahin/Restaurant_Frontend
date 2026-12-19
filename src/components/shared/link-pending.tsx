"use client";
import { LoaderCircle } from "lucide-react";
import { useLinkStatus } from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Slow-network navigation feedback (QA batch 31).
 *
 * Client-side navigation to a static route keeps the old page on screen
 * until the RSC payload arrives — loading.tsx boundaries do not show —
 * so a click on a slow connection previously gave no feedback at all for
 * seconds. This leaf must be rendered inside a <Link>; it stays invisible
 * for fast (prefetched) navigations and shows a spinner + status
 * announcement only when the navigation is still pending after 150ms.
 * The spinner stops under prefers-reduced-motion (global.css) but the
 * icon itself remains visible.
 */
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setShow(true), 150);
    return () => {
      clearTimeout(t);
      setShow(false);
    };
  }, [pending]);
  if (!pending || !show) return null;
  return (
    <span role="status" className={cn("inline-flex shrink-0 items-center", className)}>
      <LoaderCircle className="size-4 animate-spin" aria-hidden />
      <span className="sr-only">Loading…</span>
    </span>
  );
}
