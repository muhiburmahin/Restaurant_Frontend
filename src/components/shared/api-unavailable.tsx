"use client";
import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RESTAURANT } from "@/lib/constants/restaurant";

/**
 * Graceful in-page unavailable state when the configured backend is
 * unreachable. Avoids triggering the segment error boundary (and React
 * SSR error #441) while never substituting fake sample data as live.
 */
export function ApiUnavailable({
  heading = "Live data is temporarily unavailable.",
  detail = "Our server could not be reached right now. Please try again in a moment, or call us directly.",
}: {
  heading?: string;
  detail?: string;
}) {
  const router = useRouter();
  return (
    <div className="container-x py-12">
      <div
        role="alert"
        className="mx-auto max-w-2xl rounded-lg border border-error/50 bg-error/5 p-6 text-center sm:p-8"
      >
        <CircleAlert className="mx-auto size-6 text-error" aria-hidden />
        <h2 className="mt-2 font-display text-2xl font-semibold sm:text-3xl">
          {heading}
        </h2>
        <p className="mt-2 text-ink-muted">
          {detail}{" "}
          <a
            className="font-semibold text-gold-text underline"
            href={RESTAURANT.phoneHref}
          >
            {RESTAURANT.phone}
          </a>
          .
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button onClick={() => router.refresh()}>Try again</Button>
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
