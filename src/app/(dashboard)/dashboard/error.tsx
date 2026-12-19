"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Dashboard section boundary: the sidebar and parallel slots keep working;
 * only this section is replaced. retry() re-fetches and re-renders the
 * segment (Next 16), so a transient backend failure can actually recover.
 */
export default function DashboardError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : undefined;
  return (
    <div role="alert" className="rounded-lg border border-error/50 bg-error/5 p-6 sm:p-8">
      <p className="eyebrow">Dashboard</p>
      <h1 className="mt-1 font-display text-3xl font-semibold">This section could not load.</h1>
      <p className="mt-2 max-w-xl text-ink-muted">
        Nothing was changed or saved. Try again — if it keeps failing, the rest of the
        dashboard in the sidebar still works.
      </p>
      {digest && <p className="mt-2 text-sm text-ink-muted">Reference: {digest}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={retry}>Try again</Button>
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline"
        >
          Back to dashboard home
        </Link>
      </div>
    </div>
  );
}
