import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("@/lib/api/client", () => ({
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));

import {
  accessMatrix, anonymizeCustomer, archiveDish, createFaq, deactivateStaff,
  deleteCustomer, dishPayload, exportCustomerData, fetchCustomers, fetchMenuItems,
  fetchNewsletter, inviteFirstName, inviteStaff, linkIds, mapCustomer,
  mapCustomerTimeline, mapGallery, mapMenuItem, mapStaff, patchCustomer,
  reactivateStaff, resendStaffInvite, saveDish, setDishSoldOut, updateGalleryItem,
  upsertContentBlock, type AdminDish, type AdminStaff,
} from "@/features/admin/api";

const ok = <T,>(data: T) => Promise.resolve({ data, isSample: false });
const sample = <T,>(data: T) => Promise.resolve({ data, isSample: true });
beforeEach(() => apiRequest.mockReset());

const backendItem = {
  id: "i1", categoryId: "c1", slug: "steak", name: "Ember Steak",
  description: "Oak fired", priceCents: 4200, costPriceCents: 1350,
  imageUrl: null, imageAlt: null, status: "SOLD_OUT" as const,
  dietaryTags: ["GLUTEN_FREE"], allergens: ["DAIRY"], badges: ["CHEFS_PICK"],
  orderableFor: ["PICKUP"], prepMinutes: 25, version: 3,
};

describe("menu mappers + payloads", () => {
  it("cents -> dollars, enums -> UI labels, status -> sold out", () => {
    const d = mapMenuItem(backendItem);
    expect(d.price).toBe(42);
    expect(d.costPrice).toBe(13.5);
    expect(d.dietary).toEqual(["gluten-free"]);
    expect(d.allergens).toEqual(["dairy"]);
    expect(d.badges).toEqual(["Chef's pick"]);
    expect(d.isSoldOut).toBe(true);
    expect(d.category).toBe("c1");
  });
  it("payload is strict-DTO shaped: cents, no blank description", () => {
    expect(dishPayload({
      name: " Steak ", description: " ", price: 24.5, categoryId: "c1",
      allergens: [], dietary: [], prepMinutes: 15,
    })).toEqual({
      categoryId: "c1", name: "Steak", priceCents: 2450,
      costPriceCents: null, prepMinutes: 15,
    });
  });
  it("linkIds throws honestly when a tag record is not seeded", () => {
    expect(() => linkIds(["DAIRY"], [], "allergen")).toThrow(/no allergen record for DAIRY/);
    expect(linkIds(["DAIRY"], [{ id: "a1", code: "DAIRY", name: "Dairy" }], "allergen")).toEqual(["a1"]);
  });
});

describe("menu wiring (mocked transport)", () => {
  it("fetchMenuItems maps {items,meta}; demo returns labelled fallback", async () => {
    apiRequest.mockReturnValueOnce(ok({ items: [backendItem], meta: { page: 1, limit: 100, total: 250 } }));
    const r = await fetchMenuItems([]);
    // Backend total is threaded through for the truncation note.
    expect(r.total).toBe(250);
    expect(apiRequest).toHaveBeenCalledWith("GET", "/api/v1/admin/menu/items?limit=100&sort=sortOrder:asc", undefined, expect.anything(), { auth: true });
    expect(r.data[0].price).toBe(42);
    apiRequest.mockReturnValueOnce(sample({ items: [], meta: { page: 1, limit: 0, total: 0 } }));
    const demo = await fetchMenuItems([mapMenuItem(backendItem)]);
    expect(demo.isSample).toBe(true);
    expect(demo.data).toHaveLength(1);
    expect(demo.total).toBe(1);
  });
  it("86 toggle posts {soldOut} and only then flips the row", async () => {
    const dish = mapMenuItem({ ...backendItem, status: "LIVE" });
    apiRequest.mockReturnValueOnce(ok({ id: "i1", status: "SOLD_OUT", soldOut: true }));
    const r = await setDishSoldOut(dish, true);
    expect(apiRequest).toHaveBeenCalledWith("POST", "/api/v1/admin/menu/items/i1/86", { soldOut: true }, expect.anything(), { auth: true });
    expect(r.data.isSoldOut).toBe(true);
  });
  it("archive PATCHes status ARCHIVED with version", async () => {
    apiRequest.mockReturnValueOnce(ok({ ...backendItem, status: "ARCHIVED" }));
    const r = await archiveDish(mapMenuItem(backendItem));
    expect(apiRequest.mock.calls[0][2]).toEqual({ status: "ARCHIVED", version: 3 });
    expect(r.data.archived).toBe(true);
  });
  it("saveDish creates then PUTs allergen/dietary link sets by record id", async () => {
    apiRequest
      .mockReturnValueOnce(ok({ ...backendItem, status: "LIVE" }))
      .mockReturnValueOnce(ok(null))
      .mockReturnValueOnce(ok(null));
    const fallback = mapMenuItem(backendItem);
    const r = await saveDish(null, {
      name: "Ember Steak", description: "", price: 42, categoryId: "c1",
      allergens: ["dairy", "fish"], dietary: ["gluten-free"], prepMinutes: 25,
    }, fallback,
    [{ id: "a1", code: "DAIRY", name: "Dairy" }],
    [{ id: "d1", code: "GLUTEN_FREE", name: "Gluten free" }]);
    expect(apiRequest.mock.calls.map((c) => `${c[0]} ${c[1]}`)).toEqual([
      "POST /api/v1/admin/menu/items",
      "PUT /api/v1/admin/menu/items/i1/allergens",
      "PUT /api/v1/admin/menu/items/i1/dietary-tags",
    ]);
    expect(apiRequest.mock.calls[1][2]).toEqual({ allergens: [{ allergenId: "a1" }] });
    expect(apiRequest.mock.calls[2][2]).toEqual({ dietaryTagIds: ["d1"] });
    // fish has no backend code and is not claimed as saved
    expect(r.data.allergens).toEqual(["dairy"]);
  });
  it("configured failure propagates (no fake success)", async () => {
    apiRequest.mockRejectedValueOnce(new Error("403 Forbidden"));
    await expect(setDishSoldOut(mapMenuItem(backendItem), false)).rejects.toThrow("403");
  });
});

describe("customers", () => {
  const backendCustomer = {
    id: "u1", email: "a@example.com", phone: "+1555", firstName: "Ada", lastName: "Lo",
    status: "ACTIVE",
    profile: { visitCount: 7, lifetimeSpendCents: 123456, lastVisitAt: "2026-12-01T00:00:00Z", tags: ["Private dining"], consentSms: true, consentEmail: false },
    loyaltyAccount: { pointsBalance: 640, tier: "GOLD" }, segments: ["all", "repeat", "vip"],
  };
  it("maps profile/loyalty cents and consent", () => {
    const c = mapCustomer(backendCustomer);
    expect(c).toMatchObject({ name: "Ada Lo", visits: 7, lifetimeSpend: 1234.56, loyaltyPoints: 640, lastVisit: "2026-12-01", consentSms: true });
  });
  it("null profile/loyalty map to zeroes, not crashes", () => {
    const c = mapCustomer({ ...backendCustomer, profile: null, loyaltyAccount: null });
    expect(c.visits).toBe(0);
    expect(c.loyaltyPoints).toBe(0);
  });
  it("timeline merges orders, reservations, loyalty newest first", () => {
    const rows = mapCustomerTimeline({
      ...backendCustomer,
      orders: [{ code: "EO-1", type: "PICKUP", status: "COMPLETED", totalCents: 5000, placedAt: "2026-12-10T00:00:00Z" }],
      reservations: [{ code: "R-1", partySize: 2, startsAt: "2026-12-12T00:00:00Z", status: "SEATED" }],
      loyaltyAccount: { pointsBalance: 1, tier: "X", transactions: [{ points: 50, createdAt: "2026-12-11T00:00:00Z" }] },
    });
    expect(rows.map((r) => r.date)).toEqual(["2026-12-12", "2026-12-11", "2026-12-10"]);
    expect(rows[2].label).toContain("$50.00");
  });
  it("segment query + privacy endpoints carry exact paths/bodies", async () => {
    apiRequest.mockReturnValue(ok({ items: [backendCustomer], meta: { page: 1, limit: 100, total: 1 } }));
    await fetchCustomers([], "vip");
    expect(apiRequest.mock.calls[0][1]).toBe("/api/v1/admin/customers?limit=100&segment=vip");
    apiRequest.mockClear();
    apiRequest.mockReturnValue(ok({ id: "u1", anonymized: true }));
    await anonymizeCustomer("u1", "guest request");
    await deleteCustomer("u1", "guest request");
    await exportCustomerData("u1");
    expect(apiRequest.mock.calls.map((c) => `${c[0]} ${c[1]}`)).toEqual([
      "POST /api/v1/admin/customers/u1/anonymize",
      "POST /api/v1/admin/customers/u1/delete",
      "GET /api/v1/admin/customers/u1/data-export",
    ]);
    expect(apiRequest.mock.calls[0][2]).toEqual({ reason: "guest request" });
  });
  it("consent PATCH sends only the toggled flag", async () => {
    apiRequest.mockReturnValueOnce(ok(backendCustomer));
    const c = mapCustomer(backendCustomer);
    const r = await patchCustomer("u1", { consentEmail: true }, c);
    expect(apiRequest.mock.calls[0][2]).toEqual({ consentEmail: true });
    expect(r.data.consentEmail).toBe(true);
  });
});

describe("staff", () => {
  const backendStaff = {
    id: "s1", email: "june@example.com", phone: null, firstName: "June", lastName: "Okafor",
    roles: ["HOST"], primaryRole: "HOST", status: "INVITED",
    lastLoginAt: null, pendingInviteExpiresAt: "2026-12-25T00:00:00Z",
  };
  it("maps status/role and pending invite label", () => {
    expect(mapStaff(backendStaff)).toMatchObject({ name: "June Okafor", role: "Host", status: "Invited", phone: "—" });
    expect(mapStaff({ ...backendStaff, status: "DEACTIVATED" }).status).toBe("Suspended");
  });
  it("invite derives required firstName from email and sends role enum", async () => {
    expect(inviteFirstName("june.okafor@example.com")).toBe("June");
    apiRequest.mockReturnValueOnce(ok(backendStaff));
    const fallback = mapStaff(backendStaff) as AdminStaff;
    await inviteStaff("june.okafor@example.com", "Host", fallback);
    expect(apiRequest.mock.calls[0][1]).toBe("/api/v1/admin/staff/invite");
    expect(apiRequest.mock.calls[0][2]).toEqual({
      email: "june.okafor@example.com", firstName: "June", roles: ["HOST"],
    });
  });
  it("deactivate/reactivate/resend hit their endpoints", async () => {
    apiRequest.mockReturnValue(ok({ ...backendStaff, status: "ACTIVE" }));
    const m = mapStaff(backendStaff);
    await deactivateStaff(m);
    await reactivateStaff(m);
    await resendStaffInvite(m);
    expect(apiRequest.mock.calls.map((c) => c[1])).toEqual([
      "/api/v1/admin/staff/s1/deactivate",
      "/api/v1/admin/staff/s1/reactivate",
      "/api/v1/admin/staff/s1/resend-invite",
    ]);
  });
  it("access matrix: non-read grant = Edit, read-only = View, none = No access", () => {
    const matrix = accessMatrix([
      { name: "MANAGER", displayName: "Manager", description: "", assignableToStaff: true, activeUserCount: 1, permissions: ["dashboard.read", "menu.read", "menu.manage", "customers.read"] },
      { name: "HOST", displayName: "Host", description: "", assignableToStaff: true, activeUserCount: 1, permissions: ["reservations.read", "reservations.update"] },
    ], ["Dashboard", "Menu", "Customers", "Reservations", "Settings"], ["Manager", "Host"]);
    expect(matrix.Manager).toEqual({
      Dashboard: "View", Menu: "Edit", Customers: "View", Reservations: "No access", Settings: "No access",
    });
    expect(matrix.Host.Reservations).toBe("Edit");
  });
});

describe("content", () => {
  it("gallery enum mapping both ways (Kitchen/Private lossy, documented)", async () => {
    expect(mapGallery({ id: "g1", category: "EVENTS", imageUrl: "/x.webp", imageAlt: "x", caption: null, isPublished: true }).category).toBe("Private");
    apiRequest.mockReturnValueOnce(ok({ id: "g1", category: "FOOD", imageUrl: "/x.webp", imageAlt: "x", caption: "Pass", isPublished: true }));
    await updateGalleryItem({ id: "g1", src: "/x.webp", alt: "x", category: "Kitchen", caption: "Pass" });
    expect(apiRequest.mock.calls[0][2]).toEqual({ category: "FOOD", caption: "Pass" });
  });
  it("faq create sends required category + published", async () => {
    apiRequest.mockReturnValueOnce(ok({ id: "f1", category: "General", question: "Q?", answer: "A.", isPublished: true }));
    const r = await createFaq("Q?", "A.", { id: "tmp", category: "General", q: "Q?", a: "A.", isPublished: true });
    expect(apiRequest.mock.calls[0][2]).toEqual({ category: "General", question: "Q?", answer: "A.", isPublished: true });
    expect(r.data.id).toBe("f1");
  });
  it("content-block upsert PATCHes existing, POSTs new (slots JSON in data)", async () => {
    const existing = {
      id: "b1", pageKey: "PRESS", blockKey: "press-slots", title: null, body: null,
      data: null, imageUrl: null, isPlaceholder: false, isPublished: true, sortOrder: 0,
    };
    apiRequest.mockReturnValue(ok(existing));
    await upsertContentBlock(existing, { pageKey: "PRESS", blockKey: "press-slots", data: { intro: "x" } }, existing);
    await upsertContentBlock(undefined, { pageKey: "PRIVACY", blockKey: "legal", data: { body: "y" } }, existing);
    expect(apiRequest.mock.calls.map((c) => `${c[0]} ${c[1]}`)).toEqual([
      "PATCH /api/v1/admin/content/content-blocks/b1",
      "POST /api/v1/admin/content/content-blocks",
    ]);
  });
  it("newsletter list keeps counts and statuses", async () => {
    apiRequest.mockReturnValueOnce(ok({
      items: [{ id: "n1", email: "a@example.com", source: "footer", status: "pending", createdAt: "2026-12-01T00:00:00Z" }],
      meta: { page: 1, limit: 100, total: 321 },
      counts: { confirmed: 5, pending: 1, unsubscribed: 2 },
    }));
    const r = await fetchNewsletter({ items: [], counts: { confirmed: 0, pending: 0, unsubscribed: 0 }, total: 0 });
    expect(r.data.total).toBe(321);
    expect(r.data.counts).toEqual({ confirmed: 5, pending: 1, unsubscribed: 2 });
    expect(r.data.items[0].status).toBe("pending");
  });
  it("demo mode: mutations return labelled sample, no throw", async () => {
    apiRequest.mockImplementation((_m: string, _p: string, _b: unknown, fallback: unknown) => sample(fallback));
    const dish = mapMenuItem(backendItem) as AdminDish;
    const r = await setDishSoldOut(dish, false);
    expect(r.isSample).toBe(true);
    expect(r.data.isSoldOut).toBe(false);
  });
});
