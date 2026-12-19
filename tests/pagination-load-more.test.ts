import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dedupeAppend, hasMore, initialPager, loadNextPage,
} from "@/lib/pagination";

/**
 * Load-more pagination (push #3): backend lists are ?page&limit
 * (limit <= 100) returning { items, meta:{ total } }. Page 1 loads
 * as before; Load more appends the next page deduped by id, keeps
 * existing rows on error, and hides at end-of-list.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

interface Row { id: string }
const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id }));
const getId = (r: Row) => r.id;

describe("dedupeAppend", () => {
  it("appends fresh rows and skips ids already shown", () => {
    const { items, added } = dedupeAppend(rows("a", "b"), rows("b", "c", "c", "d"), getId);
    expect(items.map(getId)).toEqual(["a", "b", "c", "d"]);
    expect(added).toBe(2);
  });
  it("keeps the existing row object when a page overlaps", () => {
    const existing = [{ id: "a", note: "edited locally" }];
    const { items } = dedupeAppend(existing, [{ id: "a", note: "server" }], getId);
    expect(items[0].note).toBe("edited locally");
  });
});

describe("loadNextPage (mocked fetchPage)", () => {
  it("appends the next page, advances page, refreshes total", async () => {
    const fetchPage = vi.fn(async (page: number) => ({
      items: rows("c", "d"), total: 5, page,
    }));
    const state = initialPager(rows("a", "b"), 5);
    expect(hasMore(state)).toBe(true);
    const next = await loadNextPage(state, fetchPage, getId);
    expect(fetchPage).toHaveBeenCalledWith(2);
    expect(next.items.map(getId)).toEqual(["a", "b", "c", "d"]);
    expect(next.page).toBe(2);
    expect(next.total).toBe(5);
    expect(next.error).toBeNull();
    expect(hasMore(next)).toBe(true);
  });

  it("dedupes rows that shifted between pages", async () => {
    const fetchPage = vi.fn(async () => ({ items: rows("b", "c"), total: 3 }));
    const next = await loadNextPage(initialPager(rows("a", "b"), 3), fetchPage, getId);
    expect(next.items.map(getId)).toEqual(["a", "b", "c"]);
    expect(next.exhausted).toBe(true);
    expect(hasMore(next)).toBe(false);
  });

  it("error keeps existing rows and page, retry refetches same page", async () => {
    const fetchPage = vi.fn()
      .mockRejectedValueOnce(new Error("Missing required permission(s): orders.read."))
      .mockResolvedValueOnce({ items: rows("c"), total: 3 });
    const state = initialPager(rows("a", "b"), 3);
    const failed = await loadNextPage(state, fetchPage, getId);
    expect(failed.items.map(getId)).toEqual(["a", "b"]);
    expect(failed.page).toBe(1);
    expect(failed.total).toBe(3);
    expect(failed.error).toContain("orders.read");
    expect(hasMore(failed)).toBe(true);

    const retried = await loadNextPage(failed, fetchPage, getId);
    expect(fetchPage).toHaveBeenLastCalledWith(2);
    expect(retried.items.map(getId)).toEqual(["a", "b", "c"]);
    expect(retried.error).toBeNull();
  });

  it("end-of-list: reaching total exhausts and further loads no-op", async () => {
    const fetchPage = vi.fn(async () => ({ items: rows("c"), total: 3 }));
    const next = await loadNextPage(initialPager(rows("a", "b"), 3), fetchPage, getId);
    expect(next.exhausted).toBe(true);
    expect(hasMore(next)).toBe(false);
    const again = await loadNextPage(next, fetchPage, getId);
    expect(again).toBe(next);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("end-of-list: an empty page exhausts even if total shrank server-side", async () => {
    const fetchPage = vi.fn(async () => ({ items: [] as Row[], total: 250 }));
    const next = await loadNextPage(initialPager(rows("a"), 250), fetchPage, getId);
    expect(next.exhausted).toBe(true);
    expect(hasMore(next)).toBe(false);
    expect(next.items.map(getId)).toEqual(["a"]);
  });

  it("demo/short lists never fetch: shown >= total means no more", async () => {
    const fetchPage = vi.fn(async () => ({ items: rows("x"), total: 2 }));
    const state = initialPager(rows("a", "b"), 2);
    expect(hasMore(state)).toBe(false);
    expect(await loadNextPage(state, fetchPage, getId)).toBe(state);
    expect(fetchPage).not.toHaveBeenCalled();
  });
});

describe("page params reach the backend (mocked fetch)", () => {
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
  }
  const okList = (items: unknown[], total: number, page: number) =>
    new Response(JSON.stringify({
      success: true, requestId: "req_p",
      data: { items, meta: { page, limit: 100, total } },
    }), { status: 200, headers: { "Content-Type": "application/json" } });

  it("dashboard orders page 2 keeps sort, appends deduped via pager", async () => {
    await loadConfigured();
    const api = await import("@/features/dashboard/admin-api");
    const order = (id: string) => ({
      id, code: `EO-${id}`, type: "PICKUP", status: "NEW",
      paymentStatus: "PAID", guestName: "Alex", items: [],
      subtotalCents: 100, totalCents: 100,
      placedAt: "2026-12-18T23:42:00.000Z", promisedAt: null,
    });
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("page=2")
        ? okList([order("o2"), order("o3")], 3, 2)
        : okList([order("o1"), order("o2")], 3, 1));
    vi.stubGlobal("fetch", fetchMock);

    const first = await api.fetchOrders();
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://localhost:4000/api/v1/admin/orders?page=1&limit=100&sort=placedAt%3Adesc");

    const next = await loadNextPage(
      initialPager(first.data.items, first.data.meta.total),
      async (page) => {
        const r = await api.fetchOrders(page);
        return { items: r.data.items, total: r.data.meta.total };
      },
      (o) => o.backendId,
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "http://localhost:4000/api/v1/admin/orders?page=2&limit=100&sort=placedAt%3Adesc");
    expect(next.items.map((o) => o.backendId)).toEqual(["o1", "o2", "o3"]);
    expect(hasMore(next)).toBe(false);
  });

  it("customers/menu/account fetchers add &page=N only beyond page 1", async () => {
    await loadConfigured();
    const admin = await import("@/features/admin/api");
    const account = await import("@/features/account/account-api");
    const fetchMock = vi.fn(async () => okList([], 0, 2));
    vi.stubGlobal("fetch", fetchMock);

    await admin.fetchCustomers([], undefined, 2);
    await admin.fetchMenuItems([], 3);
    await account.fetchOrders(2);
    await account.fetchLoyaltyTransactions(2);
    const urls = fetchMock.mock.calls.map((c) => (c as unknown[])[0] as string);
    expect(urls).toEqual([
      "http://localhost:4000/api/v1/admin/customers?limit=100&page=2",
      "http://localhost:4000/api/v1/admin/menu/items?limit=100&sort=sortOrder:asc&page=3",
      "http://localhost:4000/api/v1/account/orders?scope=all&limit=100&page=2",
      "http://localhost:4000/api/v1/account/loyalty/transactions?limit=100&page=2",
    ]);
  });

  it("configured backend error on page 2 keeps page-1 rows", async () => {
    await loadConfigured();
    const api = await import("@/features/dashboard/admin-api");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      success: false, statusCode: 500, code: "INTERNAL",
      message: "Database unavailable.", requestId: "req_err",
    }), { status: 500, headers: { "Content-Type": "application/json" } })));

    const state = initialPager([{ backendId: "o1" }], 250);
    const next = await loadNextPage(state, async (page) => {
      const r = await api.fetchOrders(page);
      return { items: r.data.items, total: r.data.meta.total };
    }, (o) => o.backendId);
    expect(next.items).toEqual([{ backendId: "o1" }]);
    expect(next.page).toBe(1);
    expect(next.error).toContain("Database unavailable.");
  });
});
