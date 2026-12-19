"use client";
import { Button } from "@/components/ui/button";
import { RESTAURANT } from "@/lib/constants/restaurant";
export default function GlobalError({ reset }: {
  error: Error & { digest?: string }; reset: () => void;
}) {
  return (
    <main className="container-x flex min-h-[60dvh] flex-col items-center justify-center py-20 text-center">
      <h1 className="font-display text-4xl font-semibold">Something went wrong on our side.</h1>
      <p className="mt-4 max-w-md text-lg text-ink-muted">
        Your form entries are kept where possible. Try again, or call us at{" "}
        <a className="font-semibold text-gold-text underline" href={RESTAURANT.phoneHref}>{RESTAURANT.phone}</a>.
      </p>
      <Button size="lg" className="mt-8" onClick={reset}>Try again</Button>
    </main>
  );
}
