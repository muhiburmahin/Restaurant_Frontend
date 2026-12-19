"use client";
import { Button } from "@/components/ui/button";
export default function SlotError({ reset }: {
  error: Error & { digest?: string }; reset: () => void;
}) {
  return (
    <div role="alert" className="rounded-lg border border-error/50 bg-error/5 p-6">
      <h3 className="font-display text-xl font-semibold">This panel could not load.</h3>
      <p className="mt-1 text-ink-muted">The rest of the dashboard still works.</p>
      <Button variant="secondary" className="mt-4" onClick={reset}>Retry panel</Button>
    </div>
  );
}
