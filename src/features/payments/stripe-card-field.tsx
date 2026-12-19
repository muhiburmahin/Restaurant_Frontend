"use client";

/**
 * Real Stripe Elements card field. Loaded via next/dynamic (ssr:false)
 * by checkout / gift / event flows only when a publishable key is
 * configured, so demo and non-payment pages never download Stripe.js.
 * Card data stays inside Stripe's hosted iframe — this component only
 * ever sees completeness and Stripe's validation messages.
 */
import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  mountStripeCard,
  type StripeCardHandle,
} from "@/features/payments/stripe";

export interface StripeCardFieldState {
  ready: boolean;
  complete: boolean;
  /** Stripe's exact validation / load error, when present. */
  error: string | null;
}

export function StripeCardField({
  id,
  publishableKey,
  error,
  onHandle,
  onState,
}: {
  id: string;
  publishableKey: string;
  /** Parent-level error (e.g. decline) shown under the field. */
  error?: string;
  onHandle: (handle: StripeCardHandle | null) => void;
  onState: (state: StripeCardFieldState) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onHandle, onState });
  useEffect(() => {
    callbacksRef.current = { onHandle, onState };
  }, [onHandle, onState]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [elementError, setElementError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let handle: StripeCardHandle | null = null;
    const target = mountRef.current;
    if (!target) return;
    mountStripeCard({
      publishableKey,
      target,
      onChange: (event) => {
        if (cancelled) return;
        const message = event.error?.message ?? null;
        setElementError(message);
        callbacksRef.current.onState({
          ready: true,
          complete: event.complete,
          error: message,
        });
      },
    })
      .then((mounted) => {
        if (cancelled) {
          mounted.destroy();
          return;
        }
        handle = mounted;
        setReady(true);
        callbacksRef.current.onHandle(mounted);
        callbacksRef.current.onState({
          ready: true,
          complete: false,
          error: null,
        });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        const message =
          cause instanceof Error
            ? cause.message
            : "Stripe.js could not be loaded, so card payment is " +
              "unavailable in this browser right now.";
        setLoadError(message);
        callbacksRef.current.onHandle(null);
        callbacksRef.current.onState({
          ready: false,
          complete: false,
          error: message,
        });
      });
    return () => {
      cancelled = true;
      handle?.destroy();
      callbacksRef.current.onHandle(null);
    };
  }, [publishableKey]);

  const shownError = error ?? elementError ?? loadError;
  return (
    <div>
      <div
        className={cn(
          "min-h-12 w-full rounded-input border bg-surface px-4 py-3.5",
          "transition-colors hover:border-gold-text focus-within:border-gold-text",
          shownError ? "border-error" : "border-line",
        )}
      >
        <div id={id} ref={mountRef} aria-label="Card details" />
        {!ready && !loadError && (
          <p className="text-[15px] text-ink-muted" aria-live="polite">
            Loading secure card field…
          </p>
        )}
      </div>
      {shownError && (
        <p
          role="alert"
          className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-error"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {shownError}
        </p>
      )}
    </div>
  );
}
