import { describe, expect, it } from "vitest";
import {
  EXPORT_TYPE_BY_LABEL, listItems, listTotal, mapExportJob, titleEnum,
} from "@/features/operations/api";
import {
  mapAttempts, mapGiftCard, mapGiftTxn, mapLoyaltyMember, mapPayment,
} from "@/features/operations/finance-api";
import {
  mapArea, mapCheck, mapMedia, mapMessage, mapPromo, mapSupplier,
  mapTable, mapTemplate,
} from "@/features/operations/operations-api";
import { to12h, to24h } from "@/features/operations/settings-api";
import {
  BACKEND_TO_FRONTEND_PRESET, FRONTEND_TO_BACKEND_PRESET,
  customThemeBody, mapPublicTheme,
} from "@/features/operations/theme-mapping";
import {
  mapReportsToReportData, mapRoiResult, previousRange,
  reportRangeQuery, roiRequestBody,
} from "@/features/reports/api";

describe("shared mappers", () => {
  it("unwraps { items, meta } lists and tolerates bare arrays", () => {
    expect(listItems({ items: [{ id: "1" }], meta: { total: 1 } })).toEqual([{ id: "1" }]);
    expect(listItems([{ id: "2" }])).toEqual([{ id: "2" }]);
    expect(listItems(null)).toEqual([]);
  });
  it("reads meta.total for truncation notes, falls back to shown count", () => {
    expect(listTotal({ items: [{ id: "1" }], meta: { total: 250 } })).toBe(250);
    expect(listTotal({ items: [{ id: "1" }] })).toBe(1);
    expect(listTotal([{ id: "1" }, { id: "2" }])).toBe(2);
    expect(listTotal(null)).toBe(0);
  });
  it("title-cases enums", () => {
    expect(titleEnum("PARTIALLY_REDEEMED")).toBe("Partially redeemed");
    expect(titleEnum("PAID")).toBe("Paid");
  });
  it("maps export jobs and labels without a backend type", () => {
    const job = mapExportJob({
      id: "e1", type: "gift-cards", status: "COMPLETED", rowCount: 12,
      createdAt: "2026-12-18T10:00:00Z", requestedById: "u1", hasFile: true,
    });
    expect(job).toMatchObject({ type: "Gift card ledger", status: "Ready", rows: 12 });
    expect(EXPORT_TYPE_BY_LABEL.Payments).toBe("payments");
    expect(EXPORT_TYPE_BY_LABEL.Menu).toBeNull();
    expect(EXPORT_TYPE_BY_LABEL["Audit log"]).toBeNull();
  });
});

describe("finance mappers (cents -> dollars)", () => {
  const payment = {
    id: "pay1", purpose: "ORDER", provider: "STRIPE", status: "PAID",
    amountCents: 7006, providerRef: "pi_123", orderId: "ord123456",
    createdAt: "2026-12-17T12:00:00Z",
    attempts: [{
      id: "att1", status: "SUCCEEDED", failureMessage: null,
      createdAt: "2026-12-17T12:00:00Z",
    }],
    refunds: [],
  };
  it("maps payments", () => {
    expect(mapPayment(payment)).toMatchObject({
      id: "pay1", amount: 70.06, status: "Paid", method: "Stripe", date: "2026-12-17",
    });
  });
  it("merges attempts and refunds, refund rows keep paymentId", () => {
    const attempts = mapAttempts([payment], [{
      id: "ref1", paymentId: "pay1", orderId: "ord123456", amountCents: 2500,
      status: "SUCCEEDED", reason: "Kitchen closed", providerRef: "re_1",
      createdAt: "2026-12-18T09:00:00Z",
    }]);
    expect(attempts[0]).toMatchObject({ id: "ref1", status: "Refunded", amount: 25 });
    expect(attempts[1]).toMatchObject({ id: "att1", status: "Paid", paymentId: "pay1" });
  });
  it("maps gift cards and ledger rows", () => {
    expect(mapGiftCard({
      id: "g1", code: "EO-GIFT-1", status: "PARTIALLY_REDEEMED",
      initialAmountCents: 10000, balanceCents: 7500, recipientName: "Maya",
    })).toMatchObject({ balance: 75, issued: 100, status: "Live", holder: "Maya" });
    expect(mapGiftTxn(
      { id: "t1", type: "REDEEM", amountCents: -2500, createdAt: "2026-12-17T00:00:00Z" },
      "EO-GIFT-1",
    )).toMatchObject({ kind: "Redeemed", amount: -25 });
  });
  it("maps loyalty members", () => {
    expect(mapLoyaltyMember({
      id: "m1", userId: "u1", pointsBalance: 750, tier: "REGULAR",
      updatedAt: "2026-12-17T00:00:00Z",
      user: { firstName: "Maya", lastName: "Rahman", email: "m@example.com" },
    })).toMatchObject({ name: "Maya Rahman", loyaltyPoints: 750, tier: "Regular" });
  });
});

describe("operations mappers", () => {
  it("maps areas/tables (isActive only)", () => {
    expect(mapArea({ id: "a1", name: "Terrace", capacity: 20, requiresDeposit: false, isActive: true }))
      .toMatchObject({ name: "Terrace", note: "20 seats" });
    expect(mapTable({ id: "t1", areaId: "a1", label: "P2", seats: 4, isActive: false },
      () => "Terrace")).toMatchObject({ status: "Out of service", capacity: 4 });
  });
  it("maps suppliers/checklist/templates/media/promos/messages", () => {
    expect(mapSupplier({ id: "s1", name: "Farms", kind: "Produce", distanceLabel: "Net 14" }))
      .toMatchObject({ category: "Produce", terms: "Net 14", contact: "—" });
    expect(mapCheck({ id: "c1", label: "Hearth lit", phase: "OPENING", doneToday: true }))
      .toEqual({ id: "c1", list: "opening", label: "Hearth lit", done: true });
    expect(mapTemplate({
      id: "n1", key: "booking.confirm", channel: "EMAIL",
      subject: "Confirmed", body: "Hi {name}",
    })).toMatchObject({ channel: "Email", trigger: "booking.confirm", subject: "Confirmed" });
    expect(mapMedia({
      id: "m1", publicUrl: "https://x/y.webp", altText: "Terrace",
      fileName: "y.webp", mimeType: "image/webp",
    })).toMatchObject({ src: "https://x/y.webp", alt: "Terrace" });
    expect(mapPromo({
      id: "p1", code: "EMBER10", percentOff: 10, endsAt: "2027-01-31T23:59:59Z",
      usedCount: 42, isActive: true,
    })).toMatchObject({ percent: 10, expires: "2027-01-31", uses: 42, active: true });
    expect(mapMessage({
      id: "cm1", name: "Ruth", topic: "LOST_AND_FOUND", subject: "Scarf",
      message: "Left it Sunday", status: "NEW", createdAt: "2026-12-18T10:00:00Z",
    })).toMatchObject({ topic: "Lost and found", status: "New" });
  });
});

describe("settings time conversion", () => {
  it("converts 12h <-> 24h", () => {
    expect(to24h("5:00 PM")).toBe("17:00");
    expect(to24h("12:00 AM")).toBe("00:00");
    expect(to24h("11:00 AM")).toBe("11:00");
    expect(to24h("17:30")).toBe("17:30");
    expect(to24h("nope")).toBeNull();
    expect(to12h("17:00")).toBe("5:00 PM");
    expect(to12h("00:00")).toBe("12:00 AM");
  });
});

describe("theme mapping", () => {
  it("maps frontend presets to backend keys and back", () => {
    expect(FRONTEND_TO_BACKEND_PRESET["ember-oak"]).toBe("charcoal-gold");
    expect(FRONTEND_TO_BACKEND_PRESET.midnight).toBe("navy-copper");
    expect(FRONTEND_TO_BACKEND_PRESET.forest).toBe("forest-brass");
    expect(FRONTEND_TO_BACKEND_PRESET.burgundy).toBe("burgundy-cream");
    // No backend twin: sent as a full custom body instead.
    expect(FRONTEND_TO_BACKEND_PRESET.terracotta).toBeUndefined();
    expect(FRONTEND_TO_BACKEND_PRESET.mono).toBeUndefined();
    expect(BACKEND_TO_FRONTEND_PRESET["charcoal-gold"]).toBe("ember-oak");
    expect(BACKEND_TO_FRONTEND_PRESET["deep-green-gold"]).toBe("forest");
    expect(BACKEND_TO_FRONTEND_PRESET["slate-amber"]).toBe("mono");
  });
  it("builds a full 7-colour + fonts body for custom colours", () => {
    const body = customThemeBody({
      presetId: "ember-oak", mode: "dark",
      custom: { primary: "#c9a24b", accent: "#7a5a1e", background: "#f5eedd" },
    });
    expect(body).toEqual({
      primary: "#14100B", secondary: "#C9A24B", accent: "#7A5A1E",
      background: "#F5EEDD", surface: "#EFE3C8", text: "#14100B",
      mutedText: "#5C4A33", headingFont: "Playfair Display", bodyFont: "Inter",
    });
  });
  it("maps public theme back, preserving local mode", () => {
    expect(mapPublicTheme(
      { active: { presetKey: "navy-copper" }, presets: [] }, "dark",
    )).toEqual({ presetId: "midnight", mode: "dark", custom: null });
    expect(mapPublicTheme(
      { active: { presetKey: null, secondary: "#C9A24B", accent: "#7A5A1E", background: "#F5EEDD" } },
      "light",
    )).toMatchObject({ presetId: "ember-oak", custom: { primary: "#C9A24B" } });
    expect(mapPublicTheme(null, "light")).toBeNull();
  });
});

describe("reports mapper", () => {
  it("builds range queries and previous windows", () => {
    expect(reportRangeQuery("30", "", "")).toBe("range=30d");
    expect(reportRangeQuery("today", "", "")).toBe("range=today");
    expect(reportRangeQuery("custom", "2026-12-01", "2026-12-07"))
      .toBe("range=custom&from=2026-12-01&to=2026-12-07");
    expect(previousRange("2026-12-08", "2026-12-14"))
      .toEqual({ start: "2026-12-01", end: "2026-12-07" });
  });
  it("maps backend reports into the UI model in dollars", () => {
    const data = mapReportsToReportData({
      revenue: {
        totals: {
          orders: 10, commissionableBaseCents: 100000,
          totalChargedCents: 110000, netAfterRefundsCents: 108000,
        },
        commissionSavedEstimate: { amountCents: 25000, commissionRatePercent: 25 },
        byChannel: [
          { channel: "direct-pickup", orders: 6, totalCents: 60000 },
          { channel: "direct-delivery", orders: 4, totalCents: 50000 },
        ],
      },
      reservations: { totalCovers: 40, noShowRatePercent: 2.5 },
      customers: { repeatGuestPercent: 38 },
      giftCards: { soldCents: 22500, redeemedCents: 7500 },
      payments: {},
      previousRevenue: { totals: { commissionableBaseCents: 50000 } },
    }, 30);
    expect(data.base).toBe(1000);
    expect(data.cardFees).toBe(29);
    expect(data.saved).toBe(221); // 250 estimate - 29 card fees
    expect(data.prevSaved).toBe(110.5);
    expect(data.deltaPct).toBe(100);
    expect(data.revenue).toBe(1080);
    expect(data.covers).toBe(40);
    expect(data.noShowRate).toBe("2.5%");
    expect(data.repeatGuests).toBe("38%");
    expect(data.giftSold).toBe(225);
    expect(data.channels).toHaveLength(3);
    // No backend source: honestly empty, never sample rows.
    expect(data.topDishes).toEqual([]);
    expect(data.dayparts).toEqual([]);
  });
});

describe("owner ROI wiring", () => {
  const inputs = {
    orders: "300", aov: "42", commission: "25", cardFee: "2.9",
    shift: 40, websiteCost: "",
  };
  it("builds the backend request body in cents", () => {
    expect(roiRequestBody(inputs)).toEqual({
      marketplaceOrdersPerMonth: 300, avgOrderValueCents: 4200,
      commissionPercent: 25, cardFeePercent: 2.9, shiftPercent: 40,
    });
    expect(roiRequestBody({ ...inputs, websiteCost: "199" }).websiteCostCents).toBe(19900);
  });
  it("maps the backend result (sample reconciles)", () => {
    const view = mapRoiResult({
      shiftedGmvCents: 924000, commissionAvoidedCents: 231000,
      cardFeesCents: 26796, netMonthlySavingCents: 204204,
      netAnnualSavingCents: 2450448, paybackMonths: null,
    }, inputs);
    expect(view.savedMonthly).toBe(2042.04);
    expect(view.savedYearly).toBe(24504.48);
    expect(view.marketplaceCost).toBe(2310);
    expect(view.directCost).toBe(267.96);
    expect(view.paybackMonths).toBeNull();
  });
});
