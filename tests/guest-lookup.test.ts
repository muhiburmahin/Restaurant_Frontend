import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_ENDPOINTS, lookupReservation, lookupWaitlist,
  mapLookedUpReservation, mapLookedUpWaitlist,
  SAMPLE_RESERVATION_CODE, SAMPLE_WAITLIST_CODE,
} from "@/features/account/account-api";
import {
  reservationLookupSchema, waitlistLookupSchema,
} from "@/features/account/schemas";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("guest lookup endpoint paths match backend controllers", () => {
  it("POST /public/reservations/:code/lookup + /public/waitlist/:code/lookup", () => {
    expect(ACCOUNT_ENDPOINTS.reservationLookup("EO-RES-1001-X7K2"))
      .toBe("/api/v1/public/reservations/EO-RES-1001-X7K2/lookup");
    expect(ACCOUNT_ENDPOINTS.waitlistLookup("clx1a2b3c0000abcd1234efgh"))
      .toBe("/api/v1/public/waitlist/clx1a2b3c0000abcd1234efgh/lookup");
    expect(ACCOUNT_ENDPOINTS.reservationLookup("a/b"))
      .toBe("/api/v1/public/reservations/a%2Fb/lookup");
  });
});

describe("mappers", () => {
  it("mapLookedUpReservation maps status/area/time/deposit/cancellation", () => {
    const r = mapLookedUpReservation({
      code: "EO-RES-1001-X7K2", status: "CONFIRMED",
      guestName: "Jordan Lee", partySize: 4,
      date: "2026-12-19", time: "19:30",
      area: { slug: "dining-room", name: "Dining Room" },
      occasion: "Anniversary",
      depositRequiredCents: 4000, depositStatus: "PAID",
      holdExpiresAt: null,
      cancellation: {
        freeCancellationUntil: "2026-12-18T19:30:00.000Z",
        freeCancellationNow: true,
        depositRefundableCents: 4000, depositForfeitCents: 0,
        lateCancelFeeCents: 0,
      },
    });
    expect(r.status).toBe("Confirmed");
    expect(r.timeLabel).toBe("7:30 PM");
    expect(r.area).toBe("Dining Room");
    expect(r.depositRequiredCents).toBe(4000);
    expect(r.cancellation?.freeCancellationNow).toBe(true);
  });
  it("mapLookedUpWaitlist maps position/wait range/table, nulls stay null", () => {
    const w = mapLookedUpWaitlist({
      id: "clx1", code: "clx1", status: "NOTIFIED",
      guestName: "Jordan Lee", partySize: 2, area: null,
      preferredWindow: "19-20", occasion: null,
      position: null, estimatedWaitMinutes: null,
      joinedAt: "2026-12-18T23:00:00.000Z",
      holdExpiresAt: "2026-12-18T23:40:00.000Z",
      table: { id: "t1", label: "T12" },
    });
    expect(w.status).toBe("Notified");
    expect(w.position).toBeNull();
    expect(w.estimatedWaitMinutes).toBeNull();
    expect(w.tableLabel).toBe("T12");
    const waiting = mapLookedUpWaitlist({
      code: "clx2", status: "WAITING", guestName: "Casey Wu",
      partySize: 4, area: { slug: "terrace", name: "Terrace" },
      position: 3, estimatedWaitMinutes: { min: 20, max: 30 },
      joinedAt: "2026-12-18T23:00:00.000Z", holdExpiresAt: null, table: null,
    });
    expect(waiting.position).toBe(3);
    expect(waiting.estimatedWaitMinutes).toEqual({ min: 20, max: 30 });
  });
});

describe("schemas (backend rules mirrored)", () => {
  it("reservation: code uppercased, phone required, exact messages", () => {
    const parsed = reservationLookupSchema.safeParse({
      code: " eo-res-7318 ", phone: "(555) 010-2211",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.code).toBe("EO-RES-7318");
    const empty = reservationLookupSchema.safeParse({ code: "", phone: "" });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe(
        "Enter the reservation code from your confirmation, e.g. EO-RES-1001-X7K2.",
      );
    }
  });
  it("waitlist: code case preserved (entry id), phone required", () => {
    const parsed = waitlistLookupSchema.safeParse({
      code: " clx1AbC ", phone: "(555) 010-2211",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.code).toBe("clx1AbC");
    expect(waitlistLookupSchema.safeParse({ code: "clx1", phone: "" }).success)
      .toBe(false);
  });
});

describe("demo mode (no backend configured)", () => {
  it("reservation resolves only the labelled sample + sample phone", async () => {
    const hit = await lookupReservation("eo-res-7318", "(555) 010-2211");
    expect(hit.isSample).toBe(true);
    expect(hit.data?.code).toBe(SAMPLE_RESERVATION_CODE);
    expect(hit.data?.guestName).toBe("Maya Rahman");
    expect((await lookupReservation("EO-RES-9999", "(555) 010-2211")).data)
      .toBeNull();
    expect((await lookupReservation(SAMPLE_RESERVATION_CODE, "(555) 010-9999")).data)
      .toBeNull();
  });
  it("waitlist resolves only the labelled sample + sample phone", async () => {
    const hit = await lookupWaitlist(SAMPLE_WAITLIST_CODE, "+1 555 010 2211");
    expect(hit.isSample).toBe(true);
    expect(hit.data?.position).toBe(1);
    expect((await lookupWaitlist("EO-WAIT-9999", "(555) 010-2211")).data)
      .toBeNull();
    expect((await lookupWaitlist(SAMPLE_WAITLIST_CODE, "(555) 010-9999")).data)
      .toBeNull();
  });
});

describe("configured backend (mocked fetch)", () => {
  async function loadConfigured() {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.resetModules();
    const session = await import("@/lib/auth/session");
    session.saveAuthSession({
      user: {
        id: "u1", email: "maya@example.com", phone: null,
        firstName: "Maya", lastName: null, role: "CUSTOMER",
        roles: ["CUSTOMER"], permissions: [], status: "ACTIVE",
        emailVerified: true, createdAt: "",
      },
      tokens: {
        accessToken: "access-token", refreshToken: "refresh-token",
        tokenType: "Bearer", expiresIn: "15m",
      },
    });
    return import("@/features/account/account-api");
  }

  const json = (body: unknown, status = 200) => new Response(
    JSON.stringify(body),
    { status, headers: { "Content-Type": "application/json" } },
  );

  it("lookupReservation POSTs phone in body (never query), no auth header", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => json({
      success: true,
      data: {
        code: "EO-RES-1001-X7K2", status: "CONFIRMED",
        guestName: "Jordan Lee", partySize: 4,
        date: "2026-12-19", time: "19:30",
        area: { slug: "dining-room", name: "Dining Room" },
        occasion: null, depositRequiredCents: 0, depositStatus: "UNPAID",
        holdExpiresAt: null,
        cancellation: {
          freeCancellationUntil: "2026-12-18T19:30:00.000Z",
          freeCancellationNow: true,
          depositRefundableCents: 0, depositForfeitCents: 0,
        },
      },
      requestId: "req_r1",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await api.lookupReservation("eo-res-1001-x7k2", "+1 555 010 2211");
    expect(res.isSample).toBe(false);
    expect(res.data?.status).toBe("Confirmed");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4000/api/v1/public/reservations/EO-RES-1001-X7K2/lookup");
    expect(url).not.toContain("555");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(JSON.parse(String(init.body))).toEqual({ phone: "+1 555 010 2211" });
  });

  it("lookupWaitlist keeps entry-code case, phone in body, no auth header", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => json({
      success: true,
      data: {
        id: "clx1AbC", code: "clx1AbC", status: "WAITING",
        guestName: "Jordan Lee", partySize: 2, area: null,
        preferredWindow: null, occasion: null, position: 2,
        estimatedWaitMinutes: { min: 10, max: 20 },
        joinedAt: "2026-12-18T23:00:00.000Z",
        holdExpiresAt: null, table: null,
      },
      requestId: "req_w1",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await api.lookupWaitlist("clx1AbC", "(555) 010-2211");
    expect(res.data?.position).toBe(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4000/api/v1/public/waitlist/clx1AbC/lookup");
    expect(url).not.toContain("555");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(JSON.parse(String(init.body))).toEqual({ phone: "(555) 010-2211" });
  });

  it("unknown reservation code/wrong phone rejects honestly (404)", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 404, code: "NOT_FOUND",
      message: "Reservation not found.", requestId: "req_r2",
    }, 404)));
    await expect(api.lookupReservation("EO-RES-9999", "(555) 010-2211"))
      .rejects.toMatchObject({ status: 404, message: "Reservation not found." });
  });

  it("unknown waitlist code/wrong phone rejects honestly (404)", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 404, code: "NOT_FOUND",
      message: "Waitlist entry not found.", requestId: "req_w2",
    }, 404)));
    await expect(api.lookupWaitlist("clxMissing", "(555) 010-2211"))
      .rejects.toMatchObject({ status: 404, message: "Waitlist entry not found." });
  });

  it("backend phone field error rejects with fieldErrors intact (400)", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 400, code: "VALIDATION_ERROR",
      message: "phone must be a valid phone number.",
      details: [{ field: "phone", messages: ["phone must be a valid phone number."] }],
      requestId: "req_r3",
    }, 400)));
    await expect(api.lookupReservation("EO-RES-1001-X7K2", "123"))
      .rejects.toMatchObject({ status: 400 });
  });
});
