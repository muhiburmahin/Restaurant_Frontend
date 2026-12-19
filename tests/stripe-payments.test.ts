import { describe, expect, it, vi } from "vitest";
import {
  confirmStripePayment,
  envStripePublishableKey,
  mountStripeCard,
  parsePaymentIntent,
  postCreatePaymentPath,
  resolveStripePublishableKey,
  stripeCardUnavailable,
  type StripeCardElementLike,
  type StripeLike,
} from "@/features/payments/stripe";

/* Mocked Stripe.js loader/elements — no DOM, no real keys, no network.
   Fixture keys/secrets are obviously fake test strings. */

const STUB_CONFIG = {
  stripePublishableKey: null,
  paymentsEnabled: false,
  paymentsStub: true,
};
const REAL_CONFIG = {
  stripePublishableKey: "pk_test_backend_fixture",
  paymentsEnabled: true,
  paymentsStub: false,
};
const MISCONFIGURED = {
  stripePublishableKey: null,
  paymentsEnabled: false,
  paymentsStub: false,
};

function mockStripe(confirmResult: unknown) {
  const card = {
    mount: vi.fn<(target: unknown) => void>(),
    on: vi.fn<
      (
        event: "change",
        handler: (event: { complete: boolean }) => void,
      ) => void
    >(),
    unmount: vi.fn<() => void>(),
    destroy: vi.fn<() => void>(),
  } satisfies StripeCardElementLike;
  const stripe: StripeLike = {
    elements: vi.fn(() => ({ create: vi.fn(() => card) })),
    confirmCardPayment: vi.fn(async () => confirmResult) as never,
  };
  const loader = vi.fn(async () => stripe);
  return { card, stripe, loader };
}

describe("publishable key resolution (env-gated)", () => {
  it("no key anywhere => no Stripe, stub/call-to-pay path unchanged", () => {
    expect(envStripePublishableKey(undefined)).toBeNull();
    expect(envStripePublishableKey("  ")).toBeNull();
    expect(resolveStripePublishableKey(null, null)).toBeNull();
    expect(resolveStripePublishableKey(STUB_CONFIG, null)).toBeNull();
    // Stub intent completes via stub endpoints, never Stripe.js.
    expect(
      postCreatePaymentPath(
        { paymentId: "pay_1", clientSecret: "stub_pi_1_secret_stub", stub: true },
        null,
      ),
    ).toBe("stub");
    // Real intent without a key is honestly unavailable, never faked.
    expect(
      postCreatePaymentPath(
        { paymentId: "pay_1", clientSecret: "pi_1_secret_x", stub: false },
        null,
      ),
    ).toBe("unavailable");
    expect(stripeCardUnavailable(MISCONFIGURED, null)).toBe(true);
    expect(stripeCardUnavailable(STUB_CONFIG, null)).toBe(false);
    expect(stripeCardUnavailable(null, null)).toBe(false);
  });

  it("env key enables Stripe; backend key wins; stub overrides both", () => {
    expect(envStripePublishableKey(" pk_test_env_fixture ")).toBe(
      "pk_test_env_fixture",
    );
    expect(resolveStripePublishableKey(null, "pk_test_env_fixture")).toBe(
      "pk_test_env_fixture",
    );
    expect(
      resolveStripePublishableKey(MISCONFIGURED, "pk_test_env_fixture"),
    ).toBe("pk_test_env_fixture");
    expect(stripeCardUnavailable(MISCONFIGURED, "pk_test_env_fixture")).toBe(
      false,
    );
    // Backend-served key is account-matched, so it wins over env.
    expect(resolveStripePublishableKey(REAL_CONFIG, "pk_test_env_fixture")).toBe(
      "pk_test_backend_fixture",
    );
    // Stub mode: a key must never turn a stub intent into a real charge.
    expect(resolveStripePublishableKey(STUB_CONFIG, "pk_test_env_fixture")).toBeNull();
    expect(
      postCreatePaymentPath(
        { paymentId: "pay_1", clientSecret: "stub_pi_1_secret_stub", stub: true },
        "pk_test_env_fixture",
      ),
    ).toBe("stub");
  });

  it("parses the embedded payment intent from create responses", () => {
    expect(
      parsePaymentIntent({
        paymentId: "pay_9",
        clientSecret: "pi_9_secret_x",
        providerRef: "pi_9",
        stub: false,
      }),
    ).toEqual({ paymentId: "pay_9", clientSecret: "pi_9_secret_x", stub: false });
    expect(parsePaymentIntent(null)).toBeNull();
    expect(parsePaymentIntent({ paymentId: "pay_9", stub: true })).toEqual({
      paymentId: "pay_9",
      clientSecret: null,
      stub: true,
    });
    expect(postCreatePaymentPath(null, "pk_test_env_fixture")).toBe("none");
  });
});

describe("Stripe Elements mounting (mocked loader)", () => {
  it("key + clientSecret => element mounted and confirm called with the secret", async () => {
    const { card, stripe, loader } = mockStripe({
      paymentIntent: { id: "pi_1", status: "succeeded" },
    });
    const target = { id: "mount-target" };
    const onChange = vi.fn();
    const handle = await mountStripeCard({
      publishableKey: "pk_test_env_fixture",
      target,
      onChange,
      loader,
    });
    expect(loader).toHaveBeenCalledWith("pk_test_env_fixture");
    expect(card.mount).toHaveBeenCalledWith(target);
    expect(card.on).toHaveBeenCalledWith("change", onChange);

    const confirmStatus = vi.fn(async () => ({
      status: "PAID",
      providerStatus: "succeeded",
    }));
    const outcome = await confirmStripePayment({
      handle,
      clientSecret: "pi_1_secret_x",
      paymentId: "pay_1",
      billingDetails: { name: "Maya Rahman", email: "maya@example.com" },
      confirmStatus,
      fetchStatus: vi.fn(async () => ({ status: "PAID" })),
      sleep: async () => {},
    });
    expect(stripe.confirmCardPayment).toHaveBeenCalledWith("pi_1_secret_x", {
      payment_method: {
        card,
        billing_details: { name: "Maya Rahman", email: "maya@example.com" },
      },
    });
    // Success still verifies with the backend before counting as paid.
    expect(confirmStatus).toHaveBeenCalledWith("pay_1");
    expect(outcome).toEqual({
      kind: "paid",
      status: "PAID",
      providerStatus: "succeeded",
    });
    handle.destroy();
    expect(card.unmount).toHaveBeenCalled();
  });

  it("loader returning null surfaces an honest unavailable error", async () => {
    await expect(
      mountStripeCard({
        publishableKey: "pk_test_env_fixture",
        target: {},
        loader: async () => null,
      }),
    ).rejects.toThrow(/Stripe\.js could not be loaded/);
  });
});

describe("confirm outcomes", () => {
  const base = {
    clientSecret: "pi_1_secret_x",
    paymentId: "pay_1",
    sleep: async () => {},
  };

  it("decline shows Stripe's exact error and never calls the backend", async () => {
    const confirmStatus = vi.fn(async () => ({ status: "PAID" }));
    const outcome = await confirmStripePayment({
      ...base,
      handle: {
        confirm: async () => ({
          error: {
            message: "Your card was declined.",
            code: "card_declined",
            decline_code: "generic_decline",
          },
        }),
      },
      confirmStatus,
      fetchStatus: vi.fn(async () => ({ status: "PAID" })),
    });
    expect(outcome).toEqual({
      kind: "declined",
      message: "Your card was declined.",
      code: "generic_decline",
    });
    expect(confirmStatus).not.toHaveBeenCalled();
  });

  it("processing polls backend status until PAID", async () => {
    const fetchStatus = vi
      .fn()
      .mockResolvedValueOnce({ status: "PENDING" })
      .mockResolvedValueOnce({ status: "PAID" });
    const outcome = await confirmStripePayment({
      ...base,
      handle: {
        confirm: async () => ({
          paymentIntent: { id: "pi_1", status: "processing" },
        }),
      },
      confirmStatus: async () => ({
        status: "PENDING",
        providerStatus: "processing",
      }),
      fetchStatus,
    });
    expect(fetchStatus).toHaveBeenCalledTimes(2);
    expect(outcome.kind).toBe("paid");
  });

  it("still processing after the poll cap is not claimed as paid", async () => {
    const outcome = await confirmStripePayment({
      ...base,
      pollAttempts: 2,
      handle: {
        confirm: async () => ({
          paymentIntent: { id: "pi_1", status: "requires_action" },
        }),
      },
      confirmStatus: async () => ({
        status: "PENDING",
        providerStatus: "requires_action",
      }),
      fetchStatus: async () => ({ status: "PENDING" }),
    });
    expect(outcome.kind).toBe("processing");
    if (outcome.kind === "processing") {
      expect(outcome.message).toMatch(/authentication/);
      expect(outcome.message).toMatch(/do not pay again/);
    }
  });

  it("backend FAILED and verify failure surface exact messages", async () => {
    const failed = await confirmStripePayment({
      ...base,
      handle: {
        confirm: async () => ({
          paymentIntent: { id: "pi_1", status: "succeeded" },
        }),
      },
      confirmStatus: async () => ({ status: "FAILED" }),
      fetchStatus: async () => ({ status: "FAILED" }),
    });
    expect(failed.kind).toBe("failed");

    const verifyFailed = await confirmStripePayment({
      ...base,
      handle: {
        confirm: async () => ({
          paymentIntent: { id: "pi_1", status: "succeeded" },
        }),
      },
      confirmStatus: async () => {
        throw new Error("Payment pay_1 was not found.");
      },
      fetchStatus: async () => ({ status: "PAID" }),
    });
    expect(verifyFailed).toEqual({
      kind: "verify-failed",
      message: "Payment pay_1 was not found.",
    });
  });
});
