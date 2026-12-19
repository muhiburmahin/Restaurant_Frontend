/**
 * Stripe.js / Elements core — env-gated, lazily loaded, injectable.
 *
 * Contract (backend apps/api docs/api/FRONTEND-INTEGRATION.md §10):
 * - Create responses (order / gift-card order / event booking) embed
 *   `payment: { paymentId, clientSecret, providerRef, stub }`
 *   (orders also carry `paymentError`). There is no standalone
 *   create-intent endpoint, so the card Element is mounted first and
 *   confirmed with the returned clientSecret via confirmCardPayment.
 * - `stub: true` = labelled demo intent (clientSecret is a
 *   "<providerRef>_secret_stub" placeholder): complete via the stub
 *   endpoints, NEVER via Stripe.js, even if a key is configured.
 * - The browser result is never proof of payment: after Stripe.js
 *   confirms, POST /payments/:id/confirm-status re-reads the intent
 *   server-side, then GET /payments/:id/status is polled until
 *   PAID / DEPOSIT_HELD / FAILED (webhook settlement is async).
 * - Publishable key: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY when set,
 *   otherwise the backend-served `stripePublishableKey` from
 *   GET /public/restaurant (tri-state with paymentsEnabled /
 *   paymentsStub). A backend-served key wins over the env var when
 *   both exist — it is guaranteed to match the backend's Stripe
 *   account/mode; the env key must be from that same account/mode.
 *   No key is ever invented here.
 *
 * Card data lives only inside the Stripe-hosted Element iframe: it
 * never touches our state, logs or network calls. @stripe/stripe-js
 * (pure entry, so importing it injects nothing) is dynamic-imported
 * only when a real card field actually mounts.
 */

import type {
  Stripe, StripeCardElement, StripeCardElementOptions,
} from "@stripe/stripe-js";

/** Structural subset of the backend payments tri-state. */
export interface PaymentsConfigLike {
  stripePublishableKey: string | null;
  paymentsEnabled: boolean;
  paymentsStub: boolean;
}

/** Payment intent embedded in a create response. */
export interface PaymentIntentInfo {
  paymentId: string | null;
  clientSecret: string | null;
  stub: boolean;
}

export function parsePaymentIntent(raw: unknown): PaymentIntentInfo | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data: Record<string, unknown> = { ...raw };
  return {
    paymentId:
      typeof data.paymentId === "string" && data.paymentId
        ? data.paymentId
        : null,
    clientSecret:
      typeof data.clientSecret === "string" && data.clientSecret
        ? data.clientSecret
        : null,
    stub: data.stub === true,
  };
}

/** Env publishable key (NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY), or null. */
export function envStripePublishableKey(
  value: string | undefined = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Resolve the publishable key to initialise Stripe.js with.
 * Null when: backend is in stub/demo mode (stub intents must never be
 * confirmed with Stripe.js), or no key is configured anywhere.
 */
export function resolveStripePublishableKey(
  config: PaymentsConfigLike | null,
  envKey: string | null = envStripePublishableKey(),
): string | null {
  if (config?.paymentsStub) return null;
  if (config?.paymentsEnabled && config.stripePublishableKey) {
    return config.stripePublishableKey;
  }
  return envKey;
}

/**
 * True when a configured backend needs a real card charge but no
 * publishable key is available to confirm it in-browser (the
 * secret-without-publishable tri-state, with no env key either).
 * Callers show the honest call-to-pay path; never stub-confirm.
 */
export function stripeCardUnavailable(
  config: PaymentsConfigLike | null,
  envKey: string | null = envStripePublishableKey(),
): boolean {
  return (
    config !== null &&
    !config.paymentsStub &&
    resolveStripePublishableKey(config, envKey) === null
  );
}

export type PostCreatePaymentPath =
  /** No payment due (free / pay-at-pickup / demo sample). */
  | "none"
  /** Labelled stub intent: complete via the stub endpoints. */
  | "stub"
  /** Real intent + key + clientSecret: confirm with Stripe Elements. */
  | "stripe"
  /** Real intent that cannot be confirmed here: say so, never fake. */
  | "unavailable";

/** Decide how a create response's payment must be completed. */
export function postCreatePaymentPath(
  payment: PaymentIntentInfo | null,
  publishableKey: string | null,
): PostCreatePaymentPath {
  if (!payment) return "none";
  if (payment.stub) return "stub";
  if (publishableKey && payment.clientSecret && payment.paymentId) {
    return "stripe";
  }
  return "unavailable";
}

/* ------------------------- Stripe.js shapes ------------------------ */
/* Structural subsets so tests can inject a mocked loader/elements    */
/* without a DOM or a real Stripe account.                            */

export interface StripeCardChangeEvent {
  complete: boolean;
  empty?: boolean;
  error?: { message?: string } | null;
}

export interface StripeCardElementLike {
  mount(target: unknown): void;
  unmount(): void;
  destroy?: () => void;
  on(
    event: "change",
    handler: (event: StripeCardChangeEvent) => void,
  ): void;
}

export interface StripeConfirmResult {
  error?: { message?: string; code?: string; decline_code?: string } | null;
  paymentIntent?: { id?: string; status?: string } | null;
}

export interface StripeLike {
  elements(): {
    create(
      type: "card",
      options?: StripeCardElementOptions,
    ): StripeCardElementLike;
  };
  confirmCardPayment(
    clientSecret: string,
    data: {
      payment_method: {
        card: StripeCardElementLike;
        billing_details?: { name?: string; email?: string; phone?: string };
      };
    },
  ): Promise<StripeConfirmResult>;
}

export type StripeLoader = (
  publishableKey: string,
) => Promise<StripeLike | null>;

/**
 * Adapt the real Stripe.js object to the structural subset above
 * (tests inject the subset directly). The card Element handed back
 * to confirmCardPayment is unwrapped to the real Element.
 */
function adaptStripe(stripe: Stripe): StripeLike {
  const elements = stripe.elements();
  const realCards = new WeakMap<StripeCardElementLike, StripeCardElement>();
  return {
    elements: () => ({
      create: (type, options) => {
        const element = elements.create(type, options);
        const wrapper: StripeCardElementLike = {
          mount: (target) => {
            if (typeof target === "string" || target instanceof HTMLElement) {
              element.mount(target);
            }
          },
          unmount: () => element.unmount(),
          destroy: () => element.destroy(),
          on: (_event, handler) =>
            element.on("change", (event) =>
              handler({
                complete: event.complete,
                empty: event.empty,
                error: event.error,
              })),
        };
        realCards.set(wrapper, element);
        return wrapper;
      },
    }),
    confirmCardPayment: (clientSecret, data) => {
      const card = realCards.get(data.payment_method.card);
      if (!card) {
        return Promise.resolve({
          error: { message: "Card field is not mounted — reload and try again." },
        });
      }
      return stripe.confirmCardPayment(clientSecret, {
        payment_method: {
          card,
          ...(data.payment_method.billing_details
            ? { billing_details: data.payment_method.billing_details }
            : {}),
        },
      });
    },
  };
}

/**
 * Default loader: dynamic-imports @stripe/stripe-js/pure (nothing is
 * injected into the page until loadStripe is called) and initialises
 * Stripe.js with the publishable key. Cached per key.
 */
const stripeCache = new Map<string, Promise<StripeLike | null>>();

export const loadStripeJs: StripeLoader = (publishableKey) => {
  let cached = stripeCache.get(publishableKey);
  if (!cached) {
    cached = import("@stripe/stripe-js/pure").then(async (mod) => {
      const stripe = await mod.loadStripe(publishableKey);
      return stripe ? adaptStripe(stripe) : null;
    });
    stripeCache.set(publishableKey, cached);
  }
  return cached;
};

export interface StripeCardHandle {
  /** Confirm a PaymentIntent with the mounted card Element. */
  confirm(
    clientSecret: string,
    billingDetails?: { name?: string; email?: string; phone?: string },
  ): Promise<StripeConfirmResult>;
  destroy(): void;
}

/**
 * Load Stripe.js and mount a card Element into `target`. Card data
 * stays inside Stripe's iframe; only completeness / validation
 * messages come back through onChange.
 */
export async function mountStripeCard(opts: {
  publishableKey: string;
  target: unknown;
  onChange?: (event: StripeCardChangeEvent) => void;
  loader?: StripeLoader;
  style?: StripeCardElementOptions["style"];
}): Promise<StripeCardHandle> {
  const loader = opts.loader ?? loadStripeJs;
  const stripe = await loader(opts.publishableKey);
  if (!stripe) {
    throw new Error(
      "Stripe.js could not be loaded, so card payment is unavailable " +
        "in this browser right now.",
    );
  }
  const elements = stripe.elements();
  const card = elements.create("card", {
    hidePostalCode: true,
    style: opts.style ?? {
      base: {
        fontSize: "16px",
        fontFamily:
          "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",
      },
    },
  });
  if (opts.onChange) card.on("change", opts.onChange);
  card.mount(opts.target);
  return {
    confirm: (clientSecret, billingDetails) =>
      stripe.confirmCardPayment(clientSecret, {
        payment_method: {
          card,
          ...(billingDetails ? { billing_details: billingDetails } : {}),
        },
      }),
    destroy: () => {
      try {
        card.unmount();
      } catch {
        /* already unmounted */
      }
      card.destroy?.();
    },
  };
}

/* --------------------- confirm + backend verify -------------------- */

export interface BackendPaymentStatus {
  status: string;
  providerStatus?: string;
  demoConfirmed?: boolean;
}

export type StripePaymentOutcome =
  | { kind: "paid"; status: string; providerStatus?: string }
  /** Stripe declined / rejected the card; message is Stripe's exact text. */
  | { kind: "declined"; message: string; code?: string }
  /** Backend marked the payment FAILED. */
  | { kind: "failed"; message: string; status: string }
  /** Still settling (processing / requires_action / webhook lag). */
  | {
      kind: "processing";
      message: string;
      providerStatus?: string;
      backendStatus?: string;
    }
  /** Stripe confirmed but the backend status check itself failed. */
  | { kind: "verify-failed"; message: string };

const PAID_STATUSES = new Set(["PAID", "DEPOSIT_HELD"]);

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Confirm with Stripe.js, then verify with the backend
 * (confirm-status, then status polling). Only a backend
 * PAID / DEPOSIT_HELD counts as paid — never the browser result.
 */
export async function confirmStripePayment(opts: {
  handle: Pick<StripeCardHandle, "confirm">;
  clientSecret: string;
  paymentId: string;
  billingDetails?: { name?: string; email?: string; phone?: string };
  /** POST /payments/:id/confirm-status — throws with the exact backend message. */
  confirmStatus: (paymentId: string) => Promise<BackendPaymentStatus>;
  /** GET /payments/:id/status — throws with the exact backend message. */
  fetchStatus: (paymentId: string) => Promise<BackendPaymentStatus>;
  pollAttempts?: number;
  pollIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<StripePaymentOutcome> {
  const result = await opts.handle.confirm(
    opts.clientSecret,
    opts.billingDetails,
  );
  if (result.error) {
    return {
      kind: "declined",
      message:
        result.error.message ??
        "Your card was declined. Try another card — you have not been charged.",
      code: result.error.decline_code ?? result.error.code,
    };
  }
  const providerStatus = result.paymentIntent?.status;
  if (providerStatus === "requires_payment_method") {
    return {
      kind: "declined",
      message:
        "Your card could not be charged. Check the card details or try " +
        "another card — you have not been charged.",
    };
  }

  const sleep = opts.sleep ?? defaultSleep;
  const attempts = opts.pollAttempts ?? 4;
  const interval = opts.pollIntervalMs ?? 2000;

  let backend: BackendPaymentStatus;
  try {
    backend = await opts.confirmStatus(opts.paymentId);
  } catch (error) {
    return {
      kind: "verify-failed",
      message:
        error instanceof Error
          ? error.message
          : "Payment status could not be verified with the restaurant.",
    };
  }
  for (let attempt = 0; ; attempt += 1) {
    if (PAID_STATUSES.has(backend.status)) {
      return {
        kind: "paid",
        status: backend.status,
        providerStatus: backend.providerStatus ?? providerStatus,
      };
    }
    if (backend.status === "FAILED") {
      return {
        kind: "failed",
        status: backend.status,
        message:
          "The payment failed and you have not been charged. " +
          "Try another card, or call us and we will take payment by phone.",
      };
    }
    if (attempt >= attempts) break;
    await sleep(interval);
    try {
      backend = await opts.fetchStatus(opts.paymentId);
    } catch (error) {
      return {
        kind: "verify-failed",
        message:
          error instanceof Error
            ? error.message
            : "Payment status could not be verified with the restaurant.",
      };
    }
  }
  return {
    kind: "processing",
    providerStatus: backend.providerStatus ?? providerStatus,
    backendStatus: backend.status,
    message:
      providerStatus === "requires_action"
        ? "Your bank still needs you to complete authentication for this " +
          "payment. It has not been confirmed yet — please do not pay " +
          "again; we will email you once it settles, or call us and we " +
          "will check it for you."
        : "Your payment is still processing and has not been confirmed " +
          "yet. Please do not pay again — we will email you once it " +
          "settles, or call us and we will check it for you.",
  };
}
