import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_ENDPOINTS, buildProfilePatch, mapProfile, mapTrackedOrder,
  SAMPLE_TRACKED_ORDER, trackOrder,
} from "@/features/account/account-api";
import {
  changePasswordSchema, profileSchema, trackOrderSchema,
} from "@/features/account/schemas";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("profile + track endpoint paths match backend controllers", () => {
  it("PATCH /auth/me, POST /auth/change-password, POST track", () => {
    expect(ACCOUNT_ENDPOINTS.authMe).toBe("/api/v1/auth/me");
    expect(ACCOUNT_ENDPOINTS.changePassword).toBe("/api/v1/auth/change-password");
    expect(ACCOUNT_ENDPOINTS.orderTrack("EO-ORD-1001-X7K2"))
      .toBe("/api/v1/public/orders/EO-ORD-1001-X7K2/track");
    expect(ACCOUNT_ENDPOINTS.orderTrack("a/b"))
      .toBe("/api/v1/public/orders/a%2Fb/track");
  });
});

describe("buildProfilePatch", () => {
  const current = {
    firstName: "Maya", lastName: "Rahman",
    phone: "+15550102211", email: "maya@example.com",
  };
  it("sends only changed fields, phone normalised to backend format", () => {
    expect(buildProfilePatch(current, { ...current })).toEqual({});
    expect(buildProfilePatch(current, { ...current, firstName: " Maya " })).toEqual({});
    expect(buildProfilePatch(current, {
      ...current, lastName: "Rahman-Chowdhury", phone: "(555) 010-9999",
    })).toEqual({ lastName: "Rahman-Chowdhury", phone: "5550109999" });
  });
  it("never sends an emptied phone (backend cannot clear it)", () => {
    expect(buildProfilePatch(current, { ...current, phone: "" })).toEqual({});
  });
});

describe("mappers", () => {
  it("mapProfile tolerates null lastName/phone", () => {
    expect(mapProfile({
      firstName: "Alex", lastName: null, phone: null, email: "a@example.com",
    })).toEqual({ firstName: "Alex", lastName: "", phone: "", email: "a@example.com" });
  });
  it("mapTrackedOrder maps status/type/cents/items/pickup code", () => {
    const o = mapTrackedOrder({
      code: "EO-ORD-1001-X7K2", type: "PICKUP", status: "READY",
      paymentStatus: "PAID", totalCents: 9146,
      placedAt: "2026-12-18T23:00:00.000Z", promisedAt: null,
      pickupCode: "1001",
      items: [{ name: "Ember Steak", quantity: 2 }],
    });
    expect(o.status).toBe("Ready");
    expect(o.statusRaw).toBe("READY");
    expect(o.total).toBe(91.46);
    expect(o.pickupCode).toBe("1001");
    expect(o.items).toEqual([{ name: "Ember Steak", qty: 2 }]);
  });
});

describe("schemas (backend rules mirrored)", () => {
  it("profile: first name required, phone 7-15 digits or blank", () => {
    expect(profileSchema.safeParse({ firstName: "", lastName: "", phone: "" }).success).toBe(false);
    expect(profileSchema.safeParse({
      firstName: "Maya", lastName: "", phone: "(555) 010-2211",
    }).success).toBe(true);
    expect(profileSchema.safeParse({
      firstName: "Maya", lastName: "", phone: "123",
    }).success).toBe(false);
  });
  it("change password: rules, confirm match, different from current", () => {
    const base = { currentPassword: "OldPass123", newPassword: "NewPass456", confirmPassword: "NewPass456" };
    expect(changePasswordSchema.safeParse(base).success).toBe(true);
    expect(changePasswordSchema.safeParse({ ...base, newPassword: "short1", confirmPassword: "short1" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...base, newPassword: "onlyletters", confirmPassword: "onlyletters" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...base, confirmPassword: "NewPass457" }).success).toBe(false);
    const same = changePasswordSchema.safeParse({
      currentPassword: "OldPass123", newPassword: "OldPass123", confirmPassword: "OldPass123",
    });
    expect(same.success).toBe(false);
    if (!same.success) {
      expect(same.error.issues[0]?.message)
        .toBe("New password must be different from your current password.");
    }
  });
  it("track: code uppercased, phone required", () => {
    const parsed = trackOrderSchema.safeParse({ code: " eo-ord-4102 ", phone: "(555) 010-2211" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.code).toBe("EO-ORD-4102");
    expect(trackOrderSchema.safeParse({ code: "EO-ORD-4102", phone: "" }).success).toBe(false);
  });
});

describe("demo mode (no backend configured)", () => {
  it("track resolves only the labelled sample order + sample phone", async () => {
    const hit = await trackOrder("eo-ord-4102", "(555) 010-2211");
    expect(hit.isSample).toBe(true);
    expect(hit.data?.code).toBe(SAMPLE_TRACKED_ORDER.code);
    const miss = await trackOrder("EO-ORD-9999", "(555) 010-2211");
    expect(miss.data).toBeNull();
    const wrongPhone = await trackOrder("EO-ORD-4102", "(555) 010-9999");
    expect(wrongPhone.data).toBeNull();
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

  it("updateProfile PATCHes /auth/me with Bearer and maps PublicUserDto", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => json({
      success: true,
      data: {
        id: "u1", email: "maya@example.com", phone: "+15550109999",
        firstName: "Maya", lastName: "Rahman-Chowdhury",
      },
      requestId: "req_1",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const current = {
      firstName: "Maya", lastName: "Rahman",
      phone: "+15550102211", email: "maya@example.com",
    };
    const res = await api.updateProfile(
      { lastName: "Rahman-Chowdhury", phone: "+15550109999" }, current,
    );
    expect(res.isSample).toBe(false);
    expect(res.data.lastName).toBe("Rahman-Chowdhury");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4000/api/v1/auth/me");
    expect(init.method).toBe("PATCH");
    expect((init.headers as Record<string, string>).Authorization)
      .toBe("Bearer access-token");
    expect(JSON.parse(String(init.body))).toEqual({
      lastName: "Rahman-Chowdhury", phone: "+15550109999",
    });
  });

  it("phone conflict surfaces backend field error, never sample success", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 409, code: "CONFLICT",
      message: "That phone number is already in use.",
      details: [{ field: "phone", messages: ["That phone number is already in use."] }],
      requestId: "req_2",
    }, 409)));
    const current = {
      firstName: "Maya", lastName: "", phone: "", email: "maya@example.com",
    };
    await expect(api.updateProfile({ phone: "+15550109999" }, current))
      .rejects.toMatchObject({ status: 409 });
  });

  it("changePassword POSTs both passwords and returns backend message", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => json({
      success: true,
      data: { message: "Password changed. Log in again on your devices." },
      requestId: "req_3",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await api.changePassword("OldPass123", "NewPass456");
    expect(res.isSample).toBe(false);
    expect(res.data.message).toContain("Log in again");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4000/api/v1/auth/change-password");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      currentPassword: "OldPass123", newPassword: "NewPass456",
    });
  });

  it("wrong current password rejects with exact 401 message", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 401, code: "INVALID_CREDENTIALS",
      message: "Current password is incorrect.", requestId: "req_4",
    }, 401)));
    // 401 triggers one refresh attempt first; make refresh fail too.
    await expect(api.changePassword("WrongPass1", "NewPass456"))
      .rejects.toMatchObject({ message: "Current password is incorrect." });
  });

  it("trackOrder POSTs phone in body (never query), no auth header", async () => {
    const api = await loadConfigured();
    const fetchMock = vi.fn(async () => json({
      success: true,
      data: {
        code: "EO-ORD-1001-X7K2", type: "DELIVERY", status: "OUT_FOR_DELIVERY",
        paymentStatus: "PAID", totalCents: 5000,
        placedAt: "2026-12-18T23:00:00.000Z", promisedAt: null,
        pickupCode: null, items: [{ name: "Soup", quantity: 1 }],
      },
      requestId: "req_5",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await api.trackOrder("eo-ord-1001-x7k2", "+1 555 010 2211");
    expect(res.isSample).toBe(false);
    expect(res.data?.status).toBe("Out for delivery");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4000/api/v1/public/orders/EO-ORD-1001-X7K2/track");
    expect(url).not.toContain("555");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(JSON.parse(String(init.body))).toEqual({ phone: "+1 555 010 2211" });
  });

  it("unknown code/wrong phone rejects honestly, no fabricated order", async () => {
    const api = await loadConfigured();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 404, code: "NOT_FOUND",
      message: "Order not found.", requestId: "req_6",
    }, 404)));
    await expect(api.trackOrder("EO-ORD-9999", "(555) 010-2211"))
      .rejects.toMatchObject({ status: 404, message: "Order not found." });
  });
});
