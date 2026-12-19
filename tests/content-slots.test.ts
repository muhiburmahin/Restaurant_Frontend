import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTENT_SLOTS, EMPTY_CONTENT_SLOTS, legalContentSchema,
  parseContentSlots, parseLegalBody, pressItemSchema, resolveLegalContent,
  resolvePressContent, withDefaultContentSlots, type ContentSlots,
} from "@/features/content/content-slots";

const filled: ContentSlots = {
  press: {
    intro: "Media enquiries welcome.",
    mediaContactName: "Alex Owner (test fixture)",
    mediaContactEmail: "press@example.com",
    mediaContactPhone: "",
    factOpened: "March 2024",
    factSeats: "64 seats",
    items: [
      { id: 1, outlet: "Example Gazette", headline: "A hearth worth travelling for", quote: "Worth travelling for.", date: "2026-01-10", url: "https://example.com/review", published: true },
      { id: 2, outlet: "Draft Weekly", headline: "Unverified draft piece here", quote: "", date: "2026-02-01", url: "", published: false },
      { id: 3, outlet: "Example Times", headline: "Newer published coverage piece", quote: "", date: "2026-03-01", url: "", published: true },
    ],
    awards: [
      { id: 1, name: "Example Award", body: "Example Body", year: "2025", published: true },
      { id: 2, name: "Draft Award", body: "Example Body", year: "2026", published: false },
    ],
  },
  privacy: { body: "Intro paragraph.\n\n## Who we are\nController details.\n\n## Your rights\nRights details.", lastUpdated: "2026-12-01" },
  terms: { body: "", lastUpdated: "" },
};

describe("content slots fallback (empty = honest placeholder)", () => {
  it("empty press resolves to all-null placeholders, no invented content", () => {
    const r = resolvePressContent(EMPTY_CONTENT_SLOTS.press);
    expect(r).toEqual({
      intro: null, mediaContact: null, factOpened: null, factSeats: null,
      items: [], awards: [], hasAdminContent: false,
    });
  });

  it("empty legal slot is placeholder; filled slot is not", () => {
    expect(resolveLegalContent(EMPTY_CONTENT_SLOTS.terms).isPlaceholder).toBe(true);
    const r = resolveLegalContent(filled.privacy);
    expect(r.isPlaceholder).toBe(false);
    expect(r.lastUpdated).toBe("2026-12-01");
    expect(r.sections.map((s) => s.heading)).toEqual([null, "Who we are", "Your rights"]);
  });

  it("whitespace-only admin text still falls back to placeholder", () => {
    expect(resolveLegalContent({ body: "  \n ", lastUpdated: "" }).isPlaceholder).toBe(true);
    expect(resolvePressContent({ ...EMPTY_CONTENT_SLOTS.press, intro: "   " }).intro).toBeNull();
  });
});

describe("content slots merge (admin content wins, drafts hidden)", () => {
  it("only published press items/awards render, newest first", () => {
    const r = resolvePressContent(filled.press);
    expect(r.items.map((i) => i.id)).toEqual([3, 1]);
    expect(r.awards.map((a) => a.id)).toEqual([1]);
    expect(r.intro).toBe("Media enquiries welcome.");
    expect(r.mediaContact).toEqual({ name: "Alex Owner (test fixture)", email: "press@example.com", phone: "" });
    expect(r.factOpened).toBe("March 2024");
    expect(r.hasAdminContent).toBe(true);
  });

  it("parseLegalBody splits headings and paragraphs", () => {
    expect(parseLegalBody("## A\nOne.\n\nTwo.\n\n## B\nThree.")).toEqual([
      { heading: "A", paragraphs: ["One.", "Two."] },
      { heading: "B", paragraphs: ["Three."] },
    ]);
  });
});

describe("stored slots parsing", () => {
  it("null/corrupt storage falls back to empty", () => {
    expect(parseContentSlots(null)).toEqual(EMPTY_CONTENT_SLOTS);
    expect(parseContentSlots("{not json")).toEqual(EMPTY_CONTENT_SLOTS);
    expect(parseContentSlots('"string"')).toEqual(EMPTY_CONTENT_SLOTS);
  });

  it("round-trips valid saved slots", () => {
    expect(parseContentSlots(JSON.stringify(filled))).toEqual(filled);
  });

  it("one invalid section falls back without blanking the others", () => {
    const bad = { ...filled, privacy: { body: "Text without a date.", lastUpdated: "" } };
    const parsed = parseContentSlots(JSON.stringify(bad));
    expect(parsed.privacy).toEqual({ body: "", lastUpdated: "" });
    expect(parsed.press.intro).toBe(filled.press.intro);
  });

  it("missing fields in an older save get empty defaults", () => {
    const parsed = parseContentSlots(JSON.stringify({ press: { intro: "Hi there, press." } }));
    expect(parsed.press.intro).toBe("Hi there, press.");
    expect(parsed.press.items).toEqual([]);
    expect(parsed.terms).toEqual({ body: "", lastUpdated: "" });
  });
});

describe("exact field validation", () => {
  it("legal body without last-updated date gives exact error", () => {
    const r = legalContentSchema.safeParse({ body: "Final text.", lastUpdated: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].path).toEqual(["lastUpdated"]);
      expect(r.error.issues[0].message).toContain("last-updated date");
    }
  });

  it("future last-updated date is rejected", () => {
    const r = legalContentSchema.safeParse({ body: "Final text.", lastUpdated: "2999-01-01" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toContain("in the future");
  });

  it("press item: future date and bad URL give exact errors", () => {
    const r = pressItemSchema.safeParse({
      id: 1, outlet: "Gazette", headline: "A real headline here", quote: "",
      date: "2999-01-01", url: "not-a-url", published: false,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const byField = Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
      expect(byField.date).toContain("in the future");
      expect(byField.url).toContain("https://");
    }
  });
});

describe("shipped approved defaults (owner-approved 2026-12-19)", () => {
  it("default press intro ships; contact/opened/seats stay empty, no invented items/awards", () => {
    const r = resolvePressContent(DEFAULT_CONTENT_SLOTS.press);
    expect(r.intro).toContain("wood-fired restaurant built around seasonal cooking");
    expect(r.intro!.length).toBeLessThanOrEqual(600);
    expect(r.mediaContact).toBeNull();
    expect(r.factOpened).toBeNull();
    expect(r.factSeats).toBeNull();
    expect(r.items).toEqual([]);
    expect(r.awards).toEqual([]);
  });

  it("default privacy/terms bodies render headed sections with bracket placeholders kept", () => {
    const privacy = resolveLegalContent(DEFAULT_CONTENT_SLOTS.privacy);
    expect(privacy.isPlaceholder).toBe(false);
    expect(privacy.lastUpdated).toBe("2026-12-19");
    expect(privacy.sections.map((s) => s.heading)).toEqual([
      "Who we are", "What we collect", "Why we use it", "Cookies",
      "Who we share it with", "How long we keep it", "Your rights",
      "Changes to this policy",
    ]);
    expect(DEFAULT_CONTENT_SLOTS.privacy.body).toContain("[LEGAL ENTITY NAME]");
    expect(DEFAULT_CONTENT_SLOTS.privacy.body).toContain("[PRIVACY EMAIL]");
    expect(DEFAULT_CONTENT_SLOTS.privacy.body).toContain("[OWNER TO CONFIRM:");

    const terms = resolveLegalContent(DEFAULT_CONTENT_SLOTS.terms);
    expect(terms.isPlaceholder).toBe(false);
    expect(terms.lastUpdated).toBe("2026-12-19");
    expect(terms.sections.map((s) => s.heading)).toEqual([
      "About these terms", "Reservations, deposits and cancellations",
      "Ordering, prices and payment", "Gift cards", "Loyalty points",
      "Events and private hire", "Cookies and acceptable use",
      "Liability and governing law", "Changes to these terms",
    ]);
    expect(DEFAULT_CONTENT_SLOTS.terms.body).toContain("[OWNER TO SUPPLY: jurisdiction]");
  });

  it("empty slots fill from defaults; admin-saved sections still win", () => {
    expect(withDefaultContentSlots(EMPTY_CONTENT_SLOTS)).toEqual(DEFAULT_CONTENT_SLOTS);
    const merged = withDefaultContentSlots(filled);
    expect(merged.press.intro).toBe("Media enquiries welcome.");
    expect(merged.privacy).toEqual(filled.privacy);
    // Terms never saved by admin -> approved default, not placeholder.
    expect(merged.terms).toEqual(DEFAULT_CONTENT_SLOTS.terms);
  });
});
