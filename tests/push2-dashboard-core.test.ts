import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_PATHS, ageLabel, cents, depositLabel, formatWallTime, listPath,
  mapChecklistItem, mapEnquiry, mapNotificationLog, mapOrder,
  mapReservation, mapReview, mapReviewStats, mapSummary, mapWaitlistEntry,
  nextOrderStatus, toCents,
} from "@/features/dashboard/admin-api";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("admin paths + pagination", () => {
  it("paths carry /api/v1 and encode ids", () => {
    expect(ADMIN_PATHS.summary).toBe("/api/v1/admin/dashboard/summary");
    expect(ADMIN_PATHS.reservationStatus("a/b"))
      .toBe("/api/v1/admin/reservations/a%2Fb/status");
    expect(ADMIN_PATHS.orderCancel("o1")).toBe("/api/v1/admin/orders/o1/cancel");
    expect(ADMIN_PATHS.enquiryQuote("e1")).toBe("/api/v1/admin/enquiries/e1/quote");
    expect(ADMIN_PATHS.reviewRecovery("r1"))
      .toBe("/api/v1/admin/reviews/r1/recovery");
    expect(ADMIN_PATHS.notificationRetry("n1"))
      .toBe("/api/v1/admin/notifications/logs/n1/retry");
  });
  it("listPath defaults page/limit and drops empty filters", () => {
    expect(listPath("/api/v1/admin/orders", { sort: "placedAt:desc", status: "" }))
      .toBe("/api/v1/admin/orders?page=1&limit=100&sort=placedAt%3Adesc");
    expect(listPath("/x", { page: 2, limit: 20, search: "EO-1" }))
      .toBe("/x?page=2&limit=20&search=EO-1");
  });
});

describe("money + time helpers", () => {
  it("cents <-> dollars", () => {
    expect(cents(284715)).toBe(2847.15);
    expect(cents(undefined)).toBe(0);
    expect(toCents(65.5)).toBe(6550);
  });
  it("wall time and age labels", () => {
    expect(formatWallTime("20:30")).toBe("8:30 PM");
    expect(formatWallTime("00:05")).toBe("12:05 AM");
    const now = Date.parse("2026-12-18T12:00:00Z");
    expect(ageLabel("2026-12-18T07:00:00Z", now)).toBe("5h ago");
    expect(ageLabel("2026-12-17T10:00:00Z", now)).toBe("Yesterday");
  });
  it("deposit labels follow backend payment statuses", () => {
    expect(depositLabel("UNPAID", 0)).toBe("Not required");
    expect(depositLabel("UNPAID", 200)).toBe("Due $200");
    expect(depositLabel("DEPOSIT_HELD", 150)).toBe("Pre-authorised $150");
    expect(depositLabel("DEPOSIT_FORFEITED", 200)).toBe("Forfeited $200");
    expect(depositLabel("REFUNDED", 200)).toBe("Released");
  });
});

describe("summary mapper", () => {
  it("maps covers/orders/alerts and keeps gated financials null", () => {
    const s = mapSummary({
      range: { localFrom: "2026-12-18", timezone: "America/New_York" },
      reservations: {
        total: 9, coversBooked: 30,
        byStatus: { SEATED: { count: 2, covers: 8 }, CONFIRMED: { count: 5, covers: 22 } },
      },
      orders: { total: 14, recognizedTotal: 12, byStatus: {}, byType: {} },
      enquiriesNew: 3, reviewsPending: 2,
      needsAttention: { waitlistWaiting: 3, overdueEnquiries: 1 },
      alerts: [{
        id: "a1", type: "RESERVATION", severity: "high", code: "R-1",
        message: "Allergy note on R-1: Peanut",
      }],
      timeSeries: [{ date: "2026-12-18", coversBooked: 30, orders: 14 }],
      financialsVisible: false,
    });
    expect(s.coversBooked).toBe(30);
    expect(s.coversSeated).toBe(8);
    expect(s.coversToArrive).toBe(22);
    expect(s.ordersTotal).toBe(14);
    expect(s.directRevenue).toBeNull();
    expect(s.giftCardsSold).toBeNull();
    expect(s.alerts[0].severity).toBe("high");
    expect(s.revenueByDay[0].value).toBeNull();
  });
  it("maps revenue cents when financials are visible", () => {
    const s = mapSummary({
      range: {}, reservations: { coversBooked: 0, byStatus: {} },
      orders: { total: 1 }, revenue: { totalChargedCents: 61240 },
      giftCards: { soldCount: 3, soldCents: 22500, redeemedCents: 7500 },
      needsAttention: {}, alerts: [], timeSeries: [],
      financialsVisible: true,
    });
    expect(s.directRevenue).toBe(612.4);
    expect(s.giftCardsSoldValue).toBe(225);
    expect(s.giftCardsRedeemedValue).toBe(75);
  });
});

describe("row mappers", () => {
  it("reservation: enums, deposit, area, wall time", () => {
    const r = mapReservation({
      id: "res1", code: "EO-RES-7330", status: "PENDING", source: "DIRECT_WEB",
      guestName: "Tom Hart", guestPhone: "(555) 010-9017", partySize: 8,
      date: "2026-12-18", time: "20:30",
      area: { slug: "dining-room", name: "Dining Room" },
      occasion: "Birthday", allergyNote: null,
      depositRequiredCents: 20000, depositStatus: "UNPAID",
    });
    expect(r).toMatchObject({
      backendId: "res1", status: "Pending", rawStatus: "PENDING",
      time: "8:30 PM", area: "Dining Room", source: "Direct",
      depositAmount: 200, depositStatus: "Due $200",
    });
  });

  it("order: cents, items, payment label, pipeline next step", () => {
    const o = mapOrder({
      id: "ord1", code: "EO-ORD-4105", type: "DELIVERY", status: "NEW",
      paymentStatus: "PAID", guestName: "Sam Whitaker",
      items: [{ name: "Cedar Salmon", quantity: 2, unitPriceCents: 3400 }],
      subtotalCents: 6800, discountCents: 680, taxCents: 543,
      tipCents: 1000, giftCardAppliedCents: 2500, totalCents: 5163,
      placedAt: "2026-12-18T23:55:00.000Z",
      promisedAt: "2026-12-19T00:40:00.000Z", pickupCode: null,
    });
    expect(o).toMatchObject({
      backendId: "ord1", type: "Delivery", status: "New",
      subtotal: 68, promo: 6.8, giftApplied: 25, total: 51.63,
      paymentStatus: "Paid",
    });
    expect(o.items[0]).toEqual({ name: "Cedar Salmon", qty: 2, price: 34 });
    expect(nextOrderStatus(o)).toBe("ACCEPTED");
    expect(nextOrderStatus({ rawStatus: "READY", type: "Delivery" }))
      .toBe("OUT_FOR_DELIVERY");
    expect(nextOrderStatus({ rawStatus: "READY", type: "Pickup" }))
      .toBe("COLLECTED");
    expect(nextOrderStatus({ rawStatus: "COLLECTED", type: "Pickup" })).toBeNull();
  });

  it("enquiry: type/status labels, quote cents, SLA fields", () => {
    const e = mapEnquiry({
      id: "enq1", code: "EO-CAT-9021", type: "CATERING", status: "NEW",
      guestName: "Ruth Adeyemi", guestEmail: "ruth@example.com",
      eventDate: "2027-01-24T00:00:00.000Z", guests: 40,
      budgetRange: "$2,000–$3,500", quoteTotalCents: 0, depositDueCents: 0,
      message: "Office lunch", createdAt: "2026-12-18T07:00:00.000Z",
      isOverdue: true, elapsedMinutes: 300, slaHours: 4,
      assignedTo: { firstName: "Alex", lastName: "Morgan" },
    }, Date.parse("2026-12-18T12:00:00Z"));
    expect(e).toMatchObject({
      backendId: "enq1", id: "EO-CAT-9021", type: "Catering",
      status: "New", eventDate: "2027-01-24", receivedAt: "5h ago",
      isOverdue: true, assignedTo: "Alex Morgan",
    });
  });

  it("review + stats: status/source labels, distribution order", () => {
    const r = mapReview({
      id: "rev1", authorName: "Lena M.", rating: 2, body: "Slow mains.",
      source: "GOOGLE", isVerified: false, dishTags: ["ribeye"],
      status: "PUBLISHED", isPinned: false, ownerReply: null,
      createdAt: "2026-11-27T12:00:00.000Z",
    });
    expect(r).toMatchObject({
      author: "Lena M.", source: "Google", status: "published",
      date: "2026-11-27", dishTag: "ribeye",
    });
    const stats = mapReviewStats({
      averageRating: 4.6, totalPublished: 128,
      distribution: { "1": 2, "2": 3, "3": 9, "4": 34, "5": 80 },
      byStatus: { PUBLISHED: 128, PENDING: 4 },
      pinnedCount: 2, maxPinned: 3, replyRatePercent: 62,
    });
    expect(stats.distribution.map((d) => d.stars)).toEqual([5, 4, 3, 2, 1]);
    expect(stats.byStatus.PENDING).toBe(4);
  });

  it("checklist, notification log, waitlist entry", () => {
    expect(mapChecklistItem({
      id: "c1", label: "Unlock door", phase: "OPENING", doneToday: true,
      lastDoneBy: { firstName: "Alex", lastName: null },
    })).toEqual({
      id: "c1", label: "Unlock door", phase: "OPENING",
      doneToday: true, doneBy: "Alex",
    });
    expect(mapNotificationLog({
      id: "n1", channel: "EMAIL", templateKey: "enquiry.quoted",
      toAddress: "tom@example.com", status: "FAILED", error: "Mailbox unavailable",
      createdAt: "2026-12-18T22:41:00.000Z",
    }).status).toBe("FAILED");
    const w = mapWaitlistEntry({
      id: "w1", code: "WL-1", status: "NOTIFIED", guestName: "Robin Fox",
      partySize: 2, position: 3, estimatedWaitMinutes: { min: 15, max: 25 },
      holdExpiresAt: "2026-12-18T23:10:00.000Z",
    });
    expect(w).toMatchObject({
      name: "Robin Fox", quotedWait: "25 min",
      status: "Notified — 10-min hold", rawStatus: "NOTIFIED",
    });
  });
});

describe("configured backend (mocked fetch)", () => {
  async function loadConfigured() {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.resetModules();
    const session = await import("@/lib/auth/session");
    session.saveAuthSession({
      user: {
        id: "u1", email: "owner@example.com", phone: null,
        firstName: "Owner", lastName: null, role: "OWNER",
        roles: ["OWNER"], permissions: ["orders.read"], status: "ACTIVE",
        emailVerified: true, createdAt: "",
      },
      tokens: {
        accessToken: "access-token", refreshToken: "refresh-token",
        tokenType: "Bearer", expiresIn: "15m",
      },
    });
    return import("@/features/dashboard/admin-api");
  }

  it("sends Bearer auth, unwraps envelope, maps list + meta + facets", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      success: true, requestId: "req_1",
      data: {
        items: [{
          id: "ord1", code: "EO-ORD-1", type: "PICKUP", status: "PREPARING",
          paymentStatus: "PAID", guestName: "Alex Park", items: [],
          subtotalCents: 5700, totalCents: 7006,
          placedAt: "2026-12-18T23:42:00.000Z", promisedAt: null,
        }],
        meta: { page: 1, limit: 100, total: 42 },
        statusCounts: { NEW: 3, PREPARING: 1 },
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await api.fetchOrders();
    expect(res.isSample).toBe(false);
    expect(res.data.meta.total).toBe(42);
    expect(res.data.statusCounts.NEW).toBe(3);
    expect(res.data.items[0].status).toBe("Preparing");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "http://localhost:4000/api/v1/admin/orders?page=1&limit=100&sort=placedAt%3Adesc");
    expect((init.headers as Record<string, string>).Authorization)
      .toBe("Bearer access-token");
  });

  it("403 surfaces as an honest ApiError, never sample data", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      success: false, statusCode: 403, code: "FORBIDDEN",
      message: "Missing required permission(s): reviews.moderate.",
      requestId: "req_2",
    }), { status: 403, headers: { "Content-Type": "application/json" } })));

    const row = api.SAMPLE_REVIEWS[0];
    await expect(api.moderateReview(row, "approve", row))
      .rejects.toMatchObject({
        status: 403,
        message: "Missing required permission(s): reviews.moderate.",
      });
  });

  it("mutation posts the exact backend body (quote cents)", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      success: true,
      data: {
        id: "enq1", code: "EO-PD-1", type: "PRIVATE_DINING", status: "QUOTED",
        guestName: "Tom Hart", guestEmail: "tom@example.com", guests: 14,
        quoteTotalCents: 168000, depositDueCents: 42000,
        createdAt: "2026-12-18T10:00:00.000Z",
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const row = { ...api.SAMPLE_ENQUIRIES[0], backendId: "enq1" };
    const res = await api.quoteEnquiry(
      row, { guests: 14, perPerson: 112.86, roomFee: 100 }, row);
    expect(res.data.quoteTotal).toBe(1680);
    expect(res.data.status).toBe("Quoted");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      guests: 14, perPersonCents: 11286, roomFeeCents: 10000,
      depositPercent: 25, sendToGuest: true,
    });
  });
});

describe("demo mode (no backend configured)", () => {
  it("returns labelled sample fallback without fetching", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    vi.resetModules();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const api = await import("@/features/dashboard/admin-api");
    const res = await api.fetchReservations();
    expect(res.isSample).toBe(true);
    expect(res.data.items.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
