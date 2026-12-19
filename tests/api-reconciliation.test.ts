import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveApiBaseUrl } from "@/lib/api/config";
import { ENDPOINTS, isIdempotentPath } from "@/lib/api/endpoints";
import {
  ApiError, apiErrorMessage, fieldErrorsFromDetails, mapFieldErrors,
  parseErrorEnvelope,
} from "@/lib/api/errors";
import {
  areaSlug, centsToDollars, dollarsToCents, mapEvents, mapGallery,
  mapMenuTree, mapReviews, mapSuites, splitName, unwrapEnvelope,
} from "@/lib/api/mappers";

describe("demo-mode detection", () => {
  it("no configured URL means demo mode", () => {
    expect(resolveApiBaseUrl(undefined, "")).toBeNull();
    expect(resolveApiBaseUrl("  ")).toBeNull();
  });
  it("configured URL is trimmed of trailing slashes", () => {
    expect(resolveApiBaseUrl("http://localhost:4000/")).toBe("http://localhost:4000");
    expect(resolveApiBaseUrl(undefined, "https://api.example.com")).toBe(
      "https://api.example.com",
    );
  });
});

describe("endpoint paths carry the /api/v1 prefix", () => {
  it("auth and public paths match the backend controllers", () => {
    expect(ENDPOINTS.authLogin).toBe("/api/v1/auth/login");
    expect(ENDPOINTS.authResendVerification).toBe("/api/v1/auth/resend-verification");
    expect(ENDPOINTS.menu).toBe("/api/v1/public/menu");
    expect(ENDPOINTS.dish("ember steak")).toBe("/api/v1/public/menu/items/ember%20steak");
    expect(ENDPOINTS.reservationCancel("EO-RES-1")).toBe(
      "/api/v1/public/reservations/EO-RES-1/cancel",
    );
    expect(ENDPOINTS.adminTheme).toBe("/api/v1/admin/theme");
  });
  it("idempotency-key paths match the backend list", () => {
    expect(isIdempotentPath(ENDPOINTS.orders)).toBe(true);
    expect(isIdempotentPath(ENDPOINTS.reservations)).toBe(true);
    expect(isIdempotentPath(ENDPOINTS.eventBookings("e1"))).toBe(true);
    expect(isIdempotentPath(ENDPOINTS.newsletter)).toBe(false);
    expect(isIdempotentPath(ENDPOINTS.authLogin)).toBe(false);
  });
});

describe("envelope + error parsing", () => {
  it("unwraps the success envelope, passes bare bodies through", () => {
    expect(unwrapEnvelope({ success: true, data: { a: 1 }, requestId: "r" }))
      .toEqual({ a: 1 });
    expect(unwrapEnvelope({ a: 1 })).toEqual({ a: 1 });
  });
  it("surfaces the exact backend message and code (wrong password)", () => {
    const err = parseErrorEnvelope(401, {
      success: false, statusCode: 401, code: "INVALID_CREDENTIALS",
      errorCode: "INVALID_CREDENTIALS",
      message: "Invalid email or password.", requestId: "req_1",
    });
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe("Invalid email or password.");
    expect(err.code).toBe("INVALID_CREDENTIALS");
    expect(apiErrorMessage(err)).toBe("Invalid email or password.");
  });
  it("maps validation details to field errors", () => {
    const err = parseErrorEnvelope(400, {
      code: "VALIDATION_ERROR",
      message: "Validation failed. Check the highlighted fields.",
      details: [
        { field: "guestPhone", messages: ["guestPhone must be 10-15 digits"] },
        { field: "partySize", messages: ["partySize is too large"] },
      ],
    });
    expect(err.fieldErrors).toEqual({
      guestPhone: "guestPhone must be 10-15 digits",
      partySize: "partySize is too large",
    });
    expect(mapFieldErrors(err, { guestPhone: "phone" })).toEqual({
      phone: "guestPhone must be 10-15 digits",
      partySize: "partySize is too large",
    });
  });
  it("handles field-scoped domain error details", () => {
    expect(fieldErrorsFromDetails({ field: "policyAccepted", message: "Accept the policy" }))
      .toEqual({ policyAccepted: "Accept the policy" });
    expect(fieldErrorsFromDetails({ entity: "order", from: "NEW", to: "DELIVERED" }))
      .toBeUndefined();
  });
});

describe("mappers (cents + enums -> view models)", () => {
  it("converts money both ways", () => {
    expect(centsToDollars(4600)).toBe(46);
    expect(dollarsToCents(70.06)).toBe(7006);
  });
  it("flattens the menu tree and labels enums", () => {
    const { dishes, categories } = mapMenuTree({
      menus: [{
        sections: [{
          categories: [{
            id: "cat1", name: "Mains",
            items: [{
              id: "i1", slug: "ember-steak", name: "Ember Steak",
              description: "Wood-fired", priceCents: 4600,
              imageUrl: null, imageAlt: null, status: "LIVE", soldOut: false,
              dietaryTags: ["GLUTEN_FREE"], allergens: ["DAIRY"],
              badges: ["SIGNATURE"], orderableFor: ["PICKUP", "DELIVERY"],
              prepMinutes: 25, categoryId: "cat1",
            }],
          }],
        }],
      }],
      standaloneCategories: [],
    });
    expect(categories).toEqual([{ id: "cat1", label: "Mains", dishCount: 1 }]);
    expect(dishes[0]).toMatchObject({
      price: 46, category: "cat1", dietary: ["gluten-free"],
      allergens: ["dairy"], badges: ["Signature"],
      orderableFor: ["pickup", "delivery"], isSoldOut: false,
    });
    expect(dishes[0].costPrice).toBeUndefined();
  });
  it("maps reviews, suites, gallery and events", () => {
    expect(mapReviews({ items: [{
      id: "r1", authorName: "Maya R.", rating: 5, body: "Great",
      source: "DIRECT_BOOKING", isVerified: true, isPinned: true,
      dishTags: ["Ember Steak"], createdAt: "2026-12-10T00:00:00Z",
    }] })[0]).toMatchObject({
      author: "Maya R.", text: "Great", source: "Direct booking",
      verifiedBooking: true, status: "published", pinned: true,
    });
    expect(mapSuites({ suites: [{
      id: "s1", name: "Oak Room", seatedCapacity: 14, standingCapacity: 22,
      hoursLabel: "5-11pm", minimumSpendCents: 90000, roomFeeCents: 10000,
      features: ["AV screen"],
    }] })[0]).toMatchObject({ seated: 14, minimumSpend: 900, roomFee: 100 });
    expect(mapGallery({ items: [{
      id: "g1", category: "ROOM", imageUrl: "/x.webp", imageAlt: "Room",
      caption: "Dining room",
    }] })[0]).toEqual({
      id: "g1", src: "/x.webp", alt: "Room", category: "Room",
      caption: "Dining room",
    });
    const event = mapEvents({ items: [{
      id: "e1", title: "Tasting", category: "TASTING", roomLabel: "Counter",
      startsAt: "2026-12-20T19:00:00-05:00", capacity: 8, seatsLeft: 3,
      imageUrl: "/e.webp", imageAlt: "Event", includes: ["5 courses"],
      isFree: false, isSoldOut: false,
      tiers: [{ id: "t1", name: "Standard", priceCents: 9500, seatsLeft: 3 }],
    }] })[0];
    expect(event).toMatchObject({
      date: "2026-12-20", pricePerPerson: 95, category: "Tasting",
      includes: "5 courses",
    });
    expect(event.tiers?.[0]).toMatchObject({ id: "t1", price: 95 });
  });
  it("slugifies areas and splits names like the backend expects", () => {
    expect(areaSlug("Dining Room")).toBe("dining-room");
    expect(areaSlug("Chef's Counter")).toBe("chefs-counter");
    expect(splitName("Maya Rahman")).toEqual({ firstName: "Maya", lastName: "Rahman" });
    expect(splitName("Maya")).toEqual({ firstName: "Maya" });
  });
});

describe("client error surfacing vs demo fallback", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("demo mode returns the labelled sample fallback without fetching", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { apiPost } = await import("@/lib/api/client");
    const result = await apiPost("/api/v1/auth/login", {}, { ok: true, demo: true });
    expect(result).toEqual({ data: { ok: true, demo: true }, isSample: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("configured backend: wrong password throws, never sample success", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      success: false, statusCode: 401, code: "INVALID_CREDENTIALS",
      message: "Invalid email or password.", requestId: "req_9",
    }), { status: 401, headers: { "Content-Type": "application/json" } })));
    const { login } = await import("@/lib/api/client");
    await expect(login("a@example.com", "wrong")).rejects.toMatchObject({
      status: 401, code: "INVALID_CREDENTIALS",
      message: "Invalid email or password.",
    });
  });

  it("configured backend: network failure throws instead of falling back", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    const { apiPost } = await import("@/lib/api/client");
    await expect(
      apiPost("/api/v1/public/reservations", {}, { code: "EO-RES-0000" }),
    ).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("configured backend: success envelope is unwrapped", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      success: true, data: { code: "EO-RES-1234" }, requestId: "req_2",
    }), { status: 201, headers: { "Content-Type": "application/json" } })));
    const { apiPost } = await import("@/lib/api/client");
    const result = await apiPost<{ code: string }>(
      "/api/v1/public/reservations", {}, { code: "fallback" },
    );
    expect(result).toEqual({ data: { code: "EO-RES-1234" }, isSample: false });
  });
});
