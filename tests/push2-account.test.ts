import { describe, expect, it } from "vitest";
import {
  ACCOUNT_ENDPOINTS, buildAcceptInvitePayload, buildModifyPayload,
  buildPreferencesPatch, classifyTokenError, labelTo24h, mapLoyalty,
  mapNewsletterResult, mapOrder, mapPreferences, mapReservation,
  listTotalOf, mapStaffInvite, mapTransactions, reorderDish, statusLabel,
  summarizeReorder, timeLabel, SAMPLE_PREFERENCES,
} from "@/features/account/account-api";
import { confirmPasswordError, passwordError } from "@/features/auth/password";
import { ApiError } from "@/lib/api/errors";

describe("account endpoint paths match backend controllers", () => {
  it("account reservations/orders/loyalty/preferences", () => {
    expect(ACCOUNT_ENDPOINTS.reservations).toBe(
      "/api/v1/account/reservations?scope=all&limit=100",
    );
    expect(ACCOUNT_ENDPOINTS.reservation("a b")).toBe("/api/v1/account/reservations/a%20b");
    expect(ACCOUNT_ENDPOINTS.reservationModify("r1")).toBe(
      "/api/v1/account/reservations/r1/modify",
    );
    expect(ACCOUNT_ENDPOINTS.reservationCancel("r1")).toBe(
      "/api/v1/account/reservations/r1/cancel",
    );
    expect(ACCOUNT_ENDPOINTS.orders).toBe("/api/v1/account/orders?scope=all&limit=100");
    expect(ACCOUNT_ENDPOINTS.orderCancel("o1")).toBe("/api/v1/account/orders/o1/cancel");
    expect(ACCOUNT_ENDPOINTS.orderReorder("o1")).toBe("/api/v1/account/orders/o1/reorder");
    expect(ACCOUNT_ENDPOINTS.loyalty).toBe("/api/v1/account/loyalty");
    expect(ACCOUNT_ENDPOINTS.loyaltyTransactions).toContain(
      "/api/v1/account/loyalty/transactions",
    );
    expect(ACCOUNT_ENDPOINTS.loyaltyRedeemQuote).toBe(
      "/api/v1/account/loyalty/redeem-quote",
    );
    expect(ACCOUNT_ENDPOINTS.preferences).toBe("/api/v1/account/preferences");
    expect(ACCOUNT_ENDPOINTS.authMe).toBe("/api/v1/auth/me");
  });

  it("emailed-token endpoints are the POST variants (GET mutates)", () => {
    expect(ACCOUNT_ENDPOINTS.staffInviteValidate).toBe(
      "/api/v1/public/staff-invites/validate",
    );
    expect(ACCOUNT_ENDPOINTS.staffInviteAccept).toBe(
      "/api/v1/public/staff-invites/accept",
    );
    expect(ACCOUNT_ENDPOINTS.newsletterConfirm).toBe(
      "/api/v1/public/newsletter/confirm",
    );
    expect(ACCOUNT_ENDPOINTS.newsletterUnsubscribe).toBe(
      "/api/v1/public/newsletter/unsubscribe",
    );
  });
});

describe("reservation mapper", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");
  it("maps backend shape: area object, HH:MM, deposit cents, can flags", () => {
    const b = mapReservation({
      id: "r1", code: "EO-RES-1001-X7K2", status: "CONFIRMED",
      partySize: 6, date: "2026-12-19", time: "19:30",
      startsAt: "2026-12-20T00:30:00.000Z",
      area: { slug: "chefs-counter", name: "Chef's Counter" },
      occasion: "Anniversary", depositRequiredCents: 15000,
      depositStatus: "PAID", canModify: true, canCancel: true,
    }, now);
    expect(b.timeLabel).toBe("7:30 PM");
    expect(b.area).toBe("Chef's Counter");
    expect(b.areaSlug).toBe("chefs-counter");
    expect(b.depositCents).toBe(15000);
    expect(b.status).toBe("Confirmed");
    expect(b.hoursUntil).toBe(37); // rounded from 36.5h
  });

  it("null area/occasion and cancelled state stay honest", () => {
    const b = mapReservation({
      id: "r2", code: "EO-RES-2", status: "NO_SHOW", partySize: 2,
      date: "2026-12-01", time: "18:00", startsAt: "2026-12-01T23:00:00.000Z",
      area: null, occasion: null, depositRequiredCents: 0,
      canModify: false, canCancel: false,
    }, now);
    expect(b.area).toBe("Dining Room");
    expect(b.occasion).toBeUndefined();
    expect(b.status).toBe("No-show");
    expect(b.canCancel).toBe(false);
  });
});

describe("order / loyalty / preferences mappers", () => {
  it("order: cents to dollars, items, cancel/reorder flags", () => {
    const o = mapOrder({
      id: "o1", code: "EO-ORD-1", type: "DELIVERY", status: "NEW",
      totalCents: 9146, placedAt: "2026-12-18T15:00:00.000Z",
      items: [{ menuItemId: "m1", name: "Ribeye", quantity: 2 }],
      canCancel: true, canReorder: true,
    });
    expect(o.total).toBe(91.46);
    expect(o.type).toBe("Delivery");
    expect(o.date).toBe("2026-12-18");
    expect(o.items[0]).toEqual({ menuItemId: "m1", name: "Ribeye", qty: 2 });
    expect(o.canCancel).toBe(true);
  });

  it("loyalty: balance, rules, next tier", () => {
    const l = mapLoyalty({
      pointsBalance: 750, lifetimePoints: 1600, tier: "REGULAR",
      nextTier: { name: "VIP", pointsToGo: 400 },
      redeemableValueCents: 2500, pointsToNextReward: 250,
      rules: { earnPointsPerDollar: 1, redeemPoints: 500, redeemValueCents: 2500 },
    });
    expect(l.points).toBe(750);
    expect(l.tier).toBe("Regular");
    expect(l.nextTier).toEqual({ name: "VIP", pointsToGo: 400 });
    expect(l.redeemPoints).toBe(500);
  });

  it("transactions: newest-first backend order becomes chronological, signed", () => {
    const rows = mapTransactions({
      items: [
        { id: "t2", type: "REDEEM", points: -500, balanceAfter: 250, reason: null, createdAt: "2026-12-10T00:00:00.000Z" },
        { id: "t1", type: "WELCOME", points: 100, balanceAfter: 750, reason: "Welcome bonus", createdAt: "2026-11-01T00:00:00.000Z" },
      ],
    });
    expect(rows.map((r) => r.id)).toEqual(["t1", "t2"]);
    expect(rows[0].label).toBe("Welcome bonus");
    expect(rows[1].label).toBe("Points redeemed");
    expect(rows[1].points).toBe(-500);
  });

  it("preferences: consent + stats from profile", () => {
    const p = mapPreferences({
      user: { id: "u1", email: "a@example.com" },
      preferences: {
        consentSms: true, consentEmail: false,
        allergenNotes: "Shellfish", visitCount: 9, lifetimeSpendCents: 124000,
      },
    });
    expect(p).toEqual({
      consentSms: true, consentEmail: false, allergenNotes: "Shellfish",
      visitCount: 9, lifetimeSpendCents: 124000,
    });
  });
});

describe("payload builders (strict DTOs: no blanks, no extras)", () => {
  it("modify sends only partySize + 24h time", () => {
    expect(buildModifyPayload({ partySize: 4, time24: "20:00" }))
      .toEqual({ partySize: 4, time: "20:00" });
  });

  it("accept-invite omits blank names, trims token/names", () => {
    expect(buildAcceptInvitePayload({
      token: "  tok1234567 ", password: "passw0rd", firstName: " Alex ", lastName: "  ",
    })).toEqual({ token: "tok1234567", password: "passw0rd", firstName: "Alex" });
  });

  it("preferences patch contains only changed fields", () => {
    const current = { ...SAMPLE_PREFERENCES, emailReceipts: true };
    expect(buildPreferencesPatch(current, { consentSms: true })).toEqual({});
    expect(buildPreferencesPatch(current, { consentEmail: true }))
      .toEqual({ consentEmail: true });
    expect(buildPreferencesPatch(current, { emailReceipts: false }))
      .toEqual({ consentEmailTransactional: false });
    expect(buildPreferencesPatch(current, { allergenNotes: "Nuts" }))
      .toEqual({ allergenNotes: "Nuts" });
  });
});

describe("reorder summary", () => {
  const lines = [
    { menuItemId: "m1", name: "Ribeye", quantity: 1, modifierOptionIds: ["x"], note: null, currentBasePriceCents: 4500, available: true, unavailableReason: null },
    { menuItemId: null, name: "Old special", quantity: 1, modifierOptionIds: [], note: null, currentBasePriceCents: null, available: false, unavailableReason: "No longer on the menu" },
    { menuItemId: "m2", name: "Tart", quantity: 2, modifierOptionIds: [], note: "warm", currentBasePriceCents: 1200, available: true, unavailableReason: null },
  ];
  it("splits addable/unavailable and counts modifier lines", () => {
    const s = summarizeReorder(lines);
    expect(s.addable.map((l) => l.name)).toEqual(["Ribeye", "Tart"]);
    expect(s.unavailable.map((l) => l.name)).toEqual(["Old special"]);
    expect(s.withModifiers).toBe(1);
  });
  it("cart dish uses current price in dollars", () => {
    expect(reorderDish(lines[0])?.price).toBe(45);
    expect(reorderDish(lines[1])).toBeNull();
  });
});

describe("token-page logic", () => {
  it("staff invite mapper labels roles", () => {
    const inv = mapStaffInvite({
      email: "host@example.com", firstName: "Alex", lastName: null,
      roles: ["HOST", "SERVER"], expiresAt: "2026-12-21T12:00:00.000Z",
    });
    expect(inv.roles).toEqual(["Host", "Server"]);
    expect(inv.lastName).toBeNull();
  });

  it("classifies expired vs invalid vs other token errors", () => {
    expect(classifyTokenError(new ApiError(400, "This invitation link has expired. Ask an admin to resend the invitation.", "TOKEN_EXPIRED"))).toBe("expired");
    expect(classifyTokenError(new ApiError(400, "This invitation link is invalid or has already been used.", "TOKEN_INVALID"))).toBe("invalid");
    expect(classifyTokenError(new ApiError(429, "Too many requests.", "RATE_LIMITED"))).toBe("other");
    expect(classifyTokenError(new Error("boom"))).toBe("other");
  });

  it("newsletter result keeps backend message + already-subscribed", () => {
    expect(mapNewsletterResult(
      { email: "a@example.com", subscribed: true, alreadySubscribed: true, message: "Already confirmed." },
      "confirm",
    )).toEqual({ email: "a@example.com", message: "Already confirmed.", alreadySubscribed: true });
    expect(mapNewsletterResult({ email: "a@example.com", subscribed: false }, "unsubscribe").message)
      .toBe("You have been unsubscribed.");
  });

  it("password rules mirror the backend schema", () => {
    expect(passwordError("")).toContain("Enter");
    expect(passwordError("abc123")).toContain("at least 8");
    expect(passwordError("abcdefgh")).toContain("number");
    expect(passwordError("12345678")).toContain("letter");
    expect(passwordError("passw0rd")).toBeUndefined();
    expect(confirmPasswordError("passw0rd", "passw0re")).toContain("do not match");
    expect(confirmPasswordError("passw0rd", "passw0rd")).toBeUndefined();
  });
});

describe("time + status labels", () => {
  it("24h <-> label round trip", () => {
    expect(timeLabel("19:30")).toBe("7:30 PM");
    expect(timeLabel("00:15")).toBe("12:15 AM");
    expect(timeLabel("12:00")).toBe("12:00 PM");
    expect(labelTo24h("7:30 PM")).toBe("19:30");
    expect(labelTo24h("12:15 AM")).toBe("00:15");
    expect(labelTo24h("19:30")).toBe("19:30");
    expect(labelTo24h("soon")).toBeNull();
  });
  it("status labels", () => {
    expect(statusLabel("OUT_FOR_DELIVERY")).toBe("Out for delivery");
    expect(statusLabel("CONFIRMED")).toBe("Confirmed");
    expect(statusLabel("SOMETHING_NEW")).toBe("Something new");
  });
});

describe("list totals (truncation notes)", () => {
  it("reads meta.total, falls back to the shown count", () => {
    expect(listTotalOf({ items: [1], meta: { total: 250 } }, 1)).toBe(250);
    expect(listTotalOf({ items: [1] }, 1)).toBe(1);
    expect(listTotalOf(null, 0)).toBe(0);
  });
});
