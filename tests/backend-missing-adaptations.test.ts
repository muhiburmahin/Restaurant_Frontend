import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionsPanelState } from "@/features/admin/sessions-state";
import {
  demoCodeError, linkTokenError, resendBlocker,
} from "@/features/auth/verify-email";
import {
  creditsCoverOutcome, orderPaymentMethod,
} from "@/features/checkout/credit-total";
import {
  giftDesignIdForSubmit, mapGiftCatalogDesigns,
} from "@/features/gift-cards/gift-designs";
import { loyaltyJoinRoute } from "@/features/loyalty/join-routing";
import { mapLegalContent, mapPress } from "@/features/public-content/mappers";
import { parseThemeChoice } from "@/lib/theme/choice";
import { DEFAULT_THEME } from "@/lib/theme/presets";

/**
 * Push #3 worker 3: backend-missing endpoint adaptations.
 * Demo mode keeps labelled sample flows; configured mode routes to
 * the closest real backend flow or an honest unavailable state —
 * never a fake success. Configured cases use mocked fetch.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

const json = (body: unknown, status = 200) => new Response(
  JSON.stringify(body),
  { status, headers: { "Content-Type": "application/json" } },
);

describe("1. passwordless loyalty join routing", () => {
  it("demo keeps the labelled sample flow", () => {
    expect(loyaltyJoinRoute({ configured: false, signedIn: false }))
      .toEqual({ kind: "demo-sample" });
    expect(loyaltyJoinRoute({ configured: false, signedIn: true }))
      .toEqual({ kind: "demo-sample" });
  });
  it("configured routes to register, or account when signed in", () => {
    expect(loyaltyJoinRoute({ configured: true, signedIn: false }))
      .toEqual({ kind: "register", href: "/register" });
    expect(loyaltyJoinRoute({ configured: true, signedIn: true }))
      .toEqual({ kind: "account", href: "/account" });
  });
});

describe("2. email verification is link-token only when configured", () => {
  it("a 6-digit code is rejected as a token; a real token passes", () => {
    expect(linkTokenError("123456")).toMatch(/too short/);
    expect(linkTokenError("")).toMatch(/verification link/);
    expect(linkTokenError("a".repeat(32))).toBeUndefined();
    expect(demoCodeError("123456")).toBeUndefined();
    expect(demoCodeError("12345")).toMatch(/6 digits/);
  });
  it("resend is blocked honestly when configured + signed out", () => {
    expect(resendBlocker({ configured: true, signedIn: false }))
      .toMatch(/Sign in first/);
    expect(resendBlocker({ configured: true, signedIn: true })).toBeNull();
    expect(resendBlocker({ configured: false, signedIn: false })).toBeNull();
  });
  it("configured submit POSTs {token} to verify-email; resend signed-out never fetches", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.resetModules();
    const fetchMock = vi.fn(async () => json({
      success: true, data: { ok: true }, requestId: "r1",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const verify = await import("@/features/auth/verify-email");
    const res = await verify.submitVerificationToken("  token-from-email-link  ");
    expect(res.isSample).toBe(false);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4000/api/v1/auth/verify-email");
    expect(JSON.parse(String(init.body))).toEqual({ token: "token-from-email-link" });
    await expect(verify.resendVerification()).rejects.toThrow(/Sign in first/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("3. content-slots document via content-blocks", () => {
  it("legal prefers the full data document over the truncated body mirror", () => {
    const full = `## Refunds\n${"x".repeat(25_000)}`;
    const legal = mapLegalContent({
      pageKey: "PRIVACY",
      blocks: [{
        blockKey: "legal", title: "Privacy", body: full.slice(0, 20_000),
        data: { body: full, lastUpdated: "2026-12-01" },
        isPlaceholder: false, updatedAt: "2026-12-10T00:00:00.000Z",
      }],
    });
    expect(legal.body).toBe(full);
    expect(legal.lastUpdated).toBe("2026-12-01");
  });
  it("legal placeholder/sample blocks stay an honest empty body", () => {
    expect(mapLegalContent({
      blocks: [{
        blockKey: "legal", title: "Privacy",
        body: "Sample privacy copy — replace before launch",
        data: { body: "Sample privacy copy — replace before launch", lastUpdated: "" },
        isPlaceholder: false, updatedAt: "2026-12-10T00:00:00.000Z",
      }],
    })).toEqual({ body: "", lastUpdated: "" });
  });
  it("press reads intro/items/awards from the press-slots data document", () => {
    const press = mapPress({
      items: [],
      blocks: [{
        blockKey: "press-slots", title: null, body: null,
        data: {
          intro: "Owner intro.",
          mediaContactName: "Elena", mediaContactEmail: "press@example.com",
          mediaContactPhone: "", factOpened: "March 2024", factSeats: "64 seats",
          items: [
            { id: 1, outlet: "City Paper", headline: "Best hearth in town", quote: "Superb.", date: "2026-11-02", url: "https://example.com/a", published: true },
            { id: 2, outlet: "Draft Weekly", headline: "Unpublished piece here", quote: "", date: "2026-11-03", url: "", published: false },
          ],
          awards: [
            { id: 1, name: "Best New Restaurant", body: "City Awards", year: "2026", published: true },
          ],
        },
        isPlaceholder: false, updatedAt: "2026-12-10T00:00:00.000Z",
      }],
    });
    expect(press.intro).toBe("Owner intro.");
    expect(press.items).toHaveLength(1);
    expect(press.items[0]).toMatchObject({ outlet: "City Paper", headline: "Best hearth in town" });
    expect(press.awards).toHaveLength(1);
    expect(press.hasAdminContent).toBe(true);
  });
});

describe("4. per-device theme mode persistence", () => {
  it("valid stored mode/preset/custom round-trip", () => {
    expect(parseThemeChoice(JSON.stringify({
      presetId: "midnight", mode: "dark",
      custom: { primary: "#112233", accent: "#445566", background: "#778899" },
    }))).toEqual({
      presetId: "midnight", mode: "dark",
      custom: { primary: "#112233", accent: "#445566", background: "#778899" },
    });
  });
  it("a stale field never discards a valid mode", () => {
    expect(parseThemeChoice(JSON.stringify({
      presetId: "gone-preset", mode: "system", custom: { primary: "red" },
    }))).toEqual({ presetId: DEFAULT_THEME.presetId, mode: "system", custom: null });
    expect(parseThemeChoice(JSON.stringify({ mode: "blue" })).mode)
      .toBe(DEFAULT_THEME.mode);
  });
  it("corrupt/absent storage yields the default theme", () => {
    expect(parseThemeChoice(null)).toEqual(DEFAULT_THEME);
    expect(parseThemeChoice("{not json")).toEqual(DEFAULT_THEME);
    expect(parseThemeChoice("[1,2]")).toEqual(DEFAULT_THEME);
  });
});

describe("5. credits cover the total at checkout", () => {
  it("configured zero-total sends CARD (backend marks PAID, no intent; PAY_AT_PICKUP is delivery-rejected)", () => {
    expect(orderPaymentMethod({ configured: true, totalDollars: 0 })).toBe("CARD");
    expect(orderPaymentMethod({ configured: true, totalDollars: 12.5 })).toBe("CARD");
  });
  it("demo keeps its previous sample behaviour", () => {
    expect(orderPaymentMethod({ configured: false, totalDollars: 0 }))
      .toBe("PAY_AT_PICKUP");
    expect(orderPaymentMethod({ configured: false, totalDollars: 12.5 })).toBe("CARD");
  });
  it("server re-price above zero is never confirmed as paid", () => {
    expect(creditsCoverOutcome({
      isSample: false, quotedTotalDollars: 0, responseTotalCents: 0,
    })).toBe("confirm");
    expect(creditsCoverOutcome({
      isSample: false, quotedTotalDollars: 0, responseTotalCents: 450,
    })).toBe("unpaid-repriced");
    expect(creditsCoverOutcome({
      isSample: true, quotedTotalDollars: 0, responseTotalCents: undefined,
    })).toBe("confirm");
  });
});

describe("6. gift design-id correspondence", () => {
  it("maps active backend designs in sortOrder, skipping inactive", () => {
    const designs = mapGiftCatalogDesigns({
      designs: [
        { id: "d2", slug: "b", name: "Second", imageUrl: null, sortOrder: 2, isActive: true },
        { id: "d1", slug: "a", name: "First", imageUrl: "https://cdn.example.com/a.webp", sortOrder: 1, isActive: true },
        { id: "d3", slug: "c", name: "Retired", imageUrl: null, sortOrder: 0, isActive: false },
      ],
    });
    expect(designs.map((d) => d.id)).toEqual(["d1", "d2"]);
    expect(designs[0].imageUrl).toBe("https://cdn.example.com/a.webp");
    expect(designs[1].imageUrl).toMatch(/^\/images\//);
  });
  it("only backend ids are sent; sample ids are omitted", () => {
    expect(giftDesignIdForSubmit("d1", ["d1", "d2"])).toBe("d1");
    expect(giftDesignIdForSubmit("hearth", ["d1", "d2"])).toBeUndefined();
    expect(giftDesignIdForSubmit("hearth", [])).toBeUndefined();
  });
  it("configured fetch hits the catalog endpoint and returns backend designs", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.resetModules();
    const fetchMock = vi.fn(async () => json({
      success: true,
      data: {
        designs: [
          { id: "clxDesign1", slug: "classic", name: "Classic", imageUrl: null, sortOrder: 0, isActive: true },
        ],
        amountOptionsCents: [2500, 5000],
      },
      requestId: "r2",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const gift = await import("@/features/gift-cards/gift-designs");
    const result = await gift.fetchGiftDesigns();
    expect(result.fromBackend).toBe(true);
    expect(result.designs.map((d) => d.id)).toEqual(["clxDesign1"]);
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe("http://localhost:4000/api/v1/public/gift-cards/catalog");
  });
  it("configured catalog failure throws (caller shows preview-only note)", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:4000");
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async () => json({
      success: false, statusCode: 500, code: "INTERNAL",
      message: "Catalog unavailable.", requestId: "r3",
    }, 500)));
    const gift = await import("@/features/gift-cards/gift-designs");
    await expect(gift.fetchGiftDesigns()).rejects.toMatchObject({ status: 500 });
  });
});

describe("7. sessions list honest state", () => {
  it("demo shows the labelled sample count", () => {
    const state = sessionsPanelState({ isSample: true, sessionCount: 5 });
    expect(state.statValue).toBe("5");
    expect(state.canRevokeCurrent).toBe(false);
  });
  it("configured never claims 0 / everyone signed out; revoke-current offered", () => {
    const state = sessionsPanelState({ isSample: false, sessionCount: 0 });
    expect(state.statValue).toBe("—");
    expect(state.emptyTitle).toMatch(/unavailable/);
    expect(state.emptyLine).not.toMatch(/Everyone is signed out/);
    expect(state.canRevokeCurrent).toBe(true);
  });
});
