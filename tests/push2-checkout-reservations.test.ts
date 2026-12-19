import { describe, expect, it } from "vitest";
import {
  mapAvailability, policyDeposit, slotLabel,
} from "@/features/reservations/availability";
import {
  buildQuoteRequest, mapLoyaltyAccount, mapPromoValidation, mapQuote,
  mapRedeemQuote, quoteToTotals,
} from "@/features/checkout/quote";
import { IdempotencyKeyHolder } from "@/features/checkout/idempotency";
import {
  mapPaymentsConfig, realCardPaymentUnavailable,
} from "@/features/payments";

/* Backend-shaped fixtures (apps/api DTOs; integer cents everywhere). */

const AVAILABILITY = {
  date: "2026-12-19",
  partySize: 4,
  timezone: "America/New_York",
  location: { slug: "flagship", name: "Ember & Oak" },
  closed: false,
  closedReason: null,
  policy: {
    bookingWindowDays: 60,
    maxOnlinePartySize: 8,
    depositPerGuestCents: 2500,
    depositPartyThreshold: 6,
    freeCancelHours: 24,
    graceMinutes: 15,
  },
  areas: [
    { slug: "dining-room", name: "Dining Room", requiresDeposit: false },
    { slug: "chefs-counter", name: "Chef's Counter", requiresDeposit: true },
  ],
  slots: [
    {
      time: "17:00", startsAt: "2026-12-19T22:00:00.000Z", service: "Dinner",
      durationMinutes: 120, available: false,
      reason: "Bookings need at least 60 minutes' notice",
      availableAreas: [], depositRequiredCents: null,
    },
    {
      time: "19:30", startsAt: "2026-12-20T00:30:00.000Z", service: "Dinner",
      durationMinutes: 120, available: true, reason: null,
      availableAreas: [
        { slug: "dining-room", name: "Dining Room", depositRequiredCents: 0 },
        { slug: "chefs-counter", name: "Chef's Counter", depositRequiredCents: 10000 },
      ],
      depositRequiredCents: 0,
    },
    {
      time: "20:00", startsAt: "2026-12-20T01:00:00.000Z", service: "Dinner",
      durationMinutes: 120, available: false,
      reason: "This seating is full",
      availableAreas: [], depositRequiredCents: null,
    },
  ],
  anyAvailable: true,
  waitlistOffered: false,
};

describe("availability mapper", () => {
  it("maps slots, reasons, areas and policy; cents become dollars", () => {
    const avail = mapAvailability(AVAILABILITY, "chefs-counter");
    expect(avail.timezone).toBe("America/New_York");
    expect(avail.policy.depositPerGuest).toBe(25);
    expect(avail.policy.depositPartyThreshold).toBe(6);
    expect(avail.areas.map((a) => a.slug)).toEqual(["dining-room", "chefs-counter"]);
    expect(avail.slots.map((s) => [s.value, s.time, s.status])).toEqual([
      ["17:00", "5:00 PM", "past"],
      ["19:30", "7:30 PM", "available"],
      ["20:00", "8:00 PM", "full"],
    ]);
    // Sold-out slots are honestly unavailable with the backend reason.
    expect(avail.slots[2]?.reason).toBe("This seating is full");
    expect(avail.slots[2]?.deposit).toBeNull();
    expect(avail.anyAvailable).toBe(true);
    expect(avail.waitlistOffered).toBe(false);
  });

  it("picks the exact per-area deposit for the selected area", () => {
    expect(mapAvailability(AVAILABILITY, "chefs-counter").slots[1]?.deposit).toBe(100);
    expect(mapAvailability(AVAILABILITY, "dining-room").slots[1]?.deposit).toBe(0);
    // No area chosen: the slot's assigned-area deposit is used.
    expect(mapAvailability(AVAILABILITY).slots[1]?.deposit).toBe(0);
  });

  it("policy deposit applies at the threshold or for deposit areas", () => {
    const avail = mapAvailability(AVAILABILITY);
    expect(policyDeposit(avail, "Dining Room", 4)).toBe(0);
    expect(policyDeposit(avail, "Dining Room", 6)).toBe(150);
    expect(policyDeposit(avail, "Chef's Counter", 2)).toBe(50);
  });

  it("survives malformed payloads without inventing slots", () => {
    const avail = mapAvailability(null);
    expect(avail.slots).toEqual([]);
    expect(avail.areas).toEqual([]);
    expect(avail.closed).toBe(false);
    expect(slotLabel("12:00")).toBe("12:00 PM");
    expect(slotLabel("00:30")).toBe("12:30 AM");
  });
});

const QUOTE = {
  type: "DELIVERY",
  currency: "usd",
  items: [
    {
      menuItemId: "dish-1", name: "Ember Chicken", quantity: 2,
      unitPriceCents: 2400, lineTotalCents: 4800, modifiers: [],
    },
  ],
  subtotalCents: 4800,
  discountCents: 480,
  promoApplied: true,
  freeDeliveryApplied: false,
  taxRateMilliPercent: 8875,
  taxCents: 383,
  deliveryFeeCents: 495,
  tipCents: 720,
  giftCardAppliedCents: 1000,
  pointsRedeemed: 500,
  pointsValueCents: 2500,
  totalCents: 2418,
  commissionableBaseCents: 4320,
  promo: { code: "EMBER10", type: "PERCENT", discountCents: 480 },
  giftCard: {
    codeLast4: "1234", balanceCents: 2500,
    appliedCents: 1000, remainingBalanceCents: 1500,
  },
  loyalty: {
    pointsBalance: 717, pointsRedeemed: 500, pointsValueCents: 2500,
    pointsRemaining: 217, redeemPoints: 500, redeemValueCents: 2500,
  },
  pointsEarnedOnCompletion: 43,
  delivery: {
    feeCents: 495, minimumCents: 1500,
    freeDeliveryThresholdCents: 6000, etaMinutes: 45,
  },
  stackingOrder: ["promo", "tax", "delivery+tip", "gift-card", "loyalty-points"],
};

describe("quote mapper", () => {
  it("maps the server breakdown to dollars and reconciles", () => {
    const quote = mapQuote(QUOTE);
    expect(quote.subtotal).toBe(48);
    expect(quote.promoDiscount).toBe(4.8);
    expect(quote.tax).toBe(3.83);
    expect(quote.taxRatePercent).toBe(8.875);
    expect(quote.deliveryFee).toBe(4.95);
    expect(quote.giftApplied).toBe(10);
    expect(quote.pointsValue).toBe(25);
    expect(quote.total).toBe(24.18);
    // subtotal - promo + tax + delivery + tip - gift - points = total
    expect(
      Math.round(
        (quote.subtotal - quote.promoDiscount + quote.tax +
          quote.deliveryFee + quote.tip - quote.giftApplied -
          quote.pointsValue) * 100,
      ),
    ).toBe(quote.totalCents);
    expect(quote.promo).toEqual({ code: "EMBER10", type: "PERCENT", discount: 4.8 });
    expect(quote.giftCard?.remainingBalance).toBe(15);
    expect(quote.loyalty?.pointsRemaining).toBe(217);
    expect(quote.delivery.freeDeliveryThreshold).toBe(60);
    expect(quote.promoNotApplied).toBeNull();
  });

  it("adapts to summary totals and carries promoNotApplied", () => {
    const quote = mapQuote({
      ...QUOTE, promo: null, discountCents: 0,
      promoNotApplied: "That promo code gives no discount on this order; it was not used.",
    });
    expect(quote.promoNotApplied).toContain("was not used");
    const totals = quoteToTotals(quote, true);
    expect(totals.afterPromo).toBe(48);
    expect(totals.pointsEligible).toBe(true);
    expect(totals.total).toBe(quote.total);
  });

  it("builds the strict DTO, omitting blank optionals", () => {
    expect(
      buildQuoteRequest({
        orderType: "pickup",
        items: [{ dishId: "dish-1", qty: 2, note: "no nuts" }, { dishId: "dish-2", qty: 1 }],
        promoCode: "  ",
        giftCardCode: undefined,
        tipDollars: 7.2,
      }),
    ).toEqual({
      type: "PICKUP",
      items: [
        { menuItemId: "dish-1", quantity: 2, note: "no nuts" },
        { menuItemId: "dish-2", quantity: 1 },
      ],
      tipCents: 720,
    });
    expect(
      buildQuoteRequest({
        orderType: "delivery",
        items: [{ dishId: "dish-1", qty: 1 }],
        promoCode: "EMBER10",
        giftCardCode: "EO-GIFT-1234",
        userId: "user-1",
        pointsToRedeem: 500,
        tipDollars: 0,
      }),
    ).toMatchObject({
      type: "DELIVERY", promoCode: "EMBER10",
      giftCardCode: "EO-GIFT-1234", userId: "user-1",
      pointsToRedeem: 500, tipCents: 0,
    });
    // Points without a user never send a dangling userId.
    const guest = buildQuoteRequest({
      orderType: "pickup", items: [{ dishId: "d", qty: 1 }],
      pointsToRedeem: 0, tipDollars: 0,
    });
    expect(guest).not.toHaveProperty("pointsToRedeem");
    expect(guest).not.toHaveProperty("userId");
  });

  it("maps promo validation, loyalty account and redeem quote", () => {
    expect(
      mapPromoValidation({
        valid: true, code: "EMBER10", type: "PERCENT",
        discountCents: 480, deliveryDiscountCents: 0,
        subtotalCents: 4800, subtotalAfterDiscountCents: 4320,
        message: 'Promo code "EMBER10" applied.',
      }),
    ).toEqual({
      code: "EMBER10", type: "PERCENT", discount: 4.8,
      deliveryDiscount: 0, message: 'Promo code "EMBER10" applied.',
    });
    expect(
      mapLoyaltyAccount({
        pointsBalance: 717, lifetimePoints: 1200, tier: "EMBER",
        rules: {
          earnPointsPerDollar: 1, redeemPoints: 500,
          redeemValueCents: 2500, welcomePoints: 100, birthdayPoints: 200,
        },
        redeemableValueCents: 2500,
      }),
    ).toEqual({
      pointsBalance: 717, redeemPoints: 500,
      redeemValue: 25, earnPointsPerDollar: 1,
    });
    expect(
      mapRedeemQuote({
        points: 500, valueCents: 2500, balanceAfter: 217,
        note: "Points are applied at checkout; this quote does not spend them.",
      }),
    ).toMatchObject({ points: 500, value: 25, balanceAfter: 217 });
  });
});

describe("idempotency key holder", () => {
  it("holds one key per intent across retries", () => {
    let n = 0;
    const holder = new IdempotencyKeyHolder(() => `key-${++n}`);
    expect(holder.peek()).toBeNull();
    expect(holder.keyFor("cart-a")).toBe("key-1");
    // Retry after an ambiguous failure: same intent, same key.
    expect(holder.keyFor("cart-a")).toBe("key-1");
    expect(holder.peek()).toBe("key-1");
  });

  it("mints a new key when the intent changes (cart/slot edit)", () => {
    let n = 0;
    const holder = new IdempotencyKeyHolder(() => `key-${++n}`);
    expect(holder.keyFor("cart-a")).toBe("key-1");
    expect(holder.keyFor("cart-b")).toBe("key-2");
    expect(holder.keyFor("cart-b")).toBe("key-2");
  });

  it("reset after success clears the key for the next attempt", () => {
    let n = 0;
    const holder = new IdempotencyKeyHolder(() => `key-${++n}`);
    expect(holder.keyFor("booking-a")).toBe("key-1");
    holder.reset();
    expect(holder.peek()).toBeNull();
    // Even the identical intent is a fresh attempt after success.
    expect(holder.keyFor("booking-a")).toBe("key-2");
  });
});

describe("payments config (Stripe tri-state)", () => {
  it("maps stub, enabled and secret-without-publishable states", () => {
    expect(
      mapPaymentsConfig({
        stripePublishableKey: null, paymentsEnabled: false, paymentsStub: true,
      }),
    ).toEqual({
      stripePublishableKey: null, paymentsEnabled: false, paymentsStub: true,
    });
    const enabled = mapPaymentsConfig({
      stripePublishableKey: "pk_test_123",
      paymentsEnabled: true, paymentsStub: false,
    });
    expect(enabled.stripePublishableKey).toBe("pk_test_123");
    expect(realCardPaymentUnavailable(enabled)).toBe(true);
    expect(
      realCardPaymentUnavailable(
        mapPaymentsConfig({
          stripePublishableKey: null,
          paymentsEnabled: false, paymentsStub: false,
        }),
      ),
    ).toBe(true);
    expect(
      realCardPaymentUnavailable(
        mapPaymentsConfig({ paymentsStub: true }),
      ),
    ).toBe(false);
    expect(realCardPaymentUnavailable(null)).toBe(false);
    expect(mapPaymentsConfig(undefined).stripePublishableKey).toBeNull();
  });
});
