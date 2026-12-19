/** Payments, attempts, refunds, tax/fee config — dashboard/finance. */
import { apiGet, apiPost, isBackendConfigured } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import type { BackendPaymentStatus } from "@/features/payments/stripe";

export {
  confirmStripePayment,
  envStripePublishableKey,
  mountStripeCard,
  parsePaymentIntent,
  postCreatePaymentPath,
  resolveStripePublishableKey,
  stripeCardUnavailable,
  type BackendPaymentStatus,
  type PaymentIntentInfo,
  type PostCreatePaymentPath,
  type StripeCardHandle,
  type StripePaymentOutcome,
} from "@/features/payments/stripe";

/**
 * Public payments configuration from GET /api/v1/public/restaurant.
 *
 * Backend tri-state (apps/api src/config/public-payments-config.ts):
 * - { stripePublishableKey: "pk_…", paymentsEnabled: true,
 *     paymentsStub: false } — real Stripe; initialise Stripe.js with
 *     the key and confirm the PaymentIntent clientSecret in-browser.
 * - { stripePublishableKey: null, paymentsEnabled: false,
 *     paymentsStub: true } — stub/demo payments; intents complete via
 *     POST /payments/:id/confirm-status and must be labelled demo.
 * - { stripePublishableKey: null, paymentsEnabled: false,
 *     paymentsStub: false } — secret key set but no publishable key:
 *     real intents exist but the browser cannot confirm them unless
 *     NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY supplies the matching key.
 *
 * Stripe Elements is wired for checkout / gift-card / event flows
 * (src/features/payments/stripe.ts + stripe-card-field.tsx, lazily
 * loaded): a real intent is confirmed with confirmCardPayment, then
 * verified via POST /payments/:id/confirm-status + status polling —
 * only a backend PAID / DEPOSIT_HELD counts as paid. Reservation
 * deposits still use the honest call-to-pay path when non-stub
 * (realCardPaymentUnavailable below). See docs/api-contract.md.
 */
export interface PaymentsConfig {
  stripePublishableKey: string | null;
  paymentsEnabled: boolean;
  paymentsStub: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function mapPaymentsConfig(raw: unknown): PaymentsConfig {
  const data: Record<string, unknown> = isRecord(raw) ? raw : {};
  return {
    stripePublishableKey:
      typeof data.stripePublishableKey === "string" && data.stripePublishableKey
        ? data.stripePublishableKey
        : null,
    paymentsEnabled: data.paymentsEnabled === true,
    paymentsStub: data.paymentsStub === true,
  };
}

/**
 * Fetch the payments tri-state. Null in demo mode (labelled sample
 * payment); throws ApiError with the exact backend message when a
 * backend is configured and the read fails.
 */
export async function fetchPaymentsConfig(): Promise<PaymentsConfig | null> {
  if (!isBackendConfigured()) return null;
  const { data, isSample } = await apiGet<unknown>(ENDPOINTS.restaurant, null);
  if (isSample) return null;
  return mapPaymentsConfig(data);
}

/**
 * True when a real card charge would be needed on a flow that does
 * not mount Stripe Elements yet (reservation deposits). Checkout /
 * gift / event flows use stripeCardUnavailable instead, which also
 * accounts for a configured publishable key.
 */
export function realCardPaymentUnavailable(
  config: PaymentsConfig | null,
): boolean {
  return config !== null && !config.paymentsStub;
}

function mapBackendPaymentStatus(raw: unknown): BackendPaymentStatus {
  const data: Record<string, unknown> = isRecord(raw) ? raw : {};
  return {
    status: typeof data.status === "string" ? data.status : "",
    providerStatus:
      typeof data.providerStatus === "string"
        ? data.providerStatus
        : undefined,
    demoConfirmed: data.demoConfirmed === true ? true : undefined,
  };
}

/**
 * POST /api/v1/payments/:id/confirm-status — the backend re-reads the
 * PaymentIntent from Stripe server-side (or demo-confirms a stub).
 * Throws ApiError with the exact backend message on failure.
 */
export async function confirmPaymentStatus(
  paymentId: string,
): Promise<BackendPaymentStatus> {
  const payload: Record<string, never> = {};
  const { data } = await apiPost<unknown>(
    ENDPOINTS.paymentConfirmStatus(paymentId),
    payload,
    null,
  );
  return mapBackendPaymentStatus(data);
}

/**
 * GET /api/v1/payments/:id/status — guest-safe status projection
 * ({ paymentId, purpose, status, amountCents, currency, stub, … }).
 * Throws ApiError with the exact backend message on failure.
 */
export async function fetchPaymentStatus(
  paymentId: string,
): Promise<BackendPaymentStatus> {
  const { data } = await apiGet<unknown>(
    ENDPOINTS.paymentStatus(paymentId),
    null,
  );
  return mapBackendPaymentStatus(data);
}
