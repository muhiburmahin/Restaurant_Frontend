"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RESTAURANT } from "@/lib/constants/restaurant";

/**
 * Account boundary: navbar/footer stay; only the account section is
 * replaced. retry() re-fetches and re-renders the segment (Next 16).
 * Booking and ordering as a guest never need this page.
 */
export default function AccountError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : undefined;
  return (
    <div className="container-x py-14">
      <div role="alert" className="mx-auto max-w-2xl rounded-lg border border-error/50 bg-error/5 p-6 text-center sm:p-8">
        <p className="eyebrow">Your account</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">We could not load your account.</h1>
        <p className="mt-2 text-ink-muted">
          Your bookings and points are safe — this is a loading problem on our side.
          Try again, or call us at{" "}
          <a className="font-semibold text-gold-text underline" href={RESTAURANT.phoneHref}>
            {RESTAURANT.phone}
          </a>
          .
        </p>
        {digest && <p className="mt-2 text-sm text-ink-muted">Reference: {digest}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button onClick={retry}>Try again</Button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline"
          >
            Back to Ember &amp; Oak
          </Link>
        </div>
      </div>
    </div>
  );
}
