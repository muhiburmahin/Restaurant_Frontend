import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EMPTY_CONTENT_SLOTS, parseContentSlots, type ContentSlots,
} from "@/features/content/content-slots-core";
import {
  legalContentSchema, pressContentSchema,
} from "@/features/content/content-slots";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 36 (2026-12-19): content-slots split. Public /press, /privacy
 * and /terms resolved admin content through content-slots.ts, whose zod
 * schemas put the ~53KB zod chunk in those routes' initial JS (batch 34
 * remainder; /press also via the media form's static schema). Fix:
 * zod-free content-slots-core.ts (types, hand parse, resolvers) for the
 * public routes + hook, schemas/write stay dashboard-only, media schema
 * dynamic-imported on first submit. The hand parser is pinned below
 * against the zod schemas as oracle: same accept/reject per section,
 * same trimmed output, one bad section never blanks the others.
 */

/** Oracle: the pre-split parseContentSlots, section by section via zod. */
function oracleParse(raw: string | null): ContentSlots {
  if (!raw) return structuredClone(EMPTY_CONTENT_SLOTS);
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return structuredClone(EMPTY_CONTENT_SLOTS); }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return structuredClone(EMPTY_CONTENT_SLOTS);
  }
  const d: Record<string, unknown> = { ...data };
  const section = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  const press = pressContentSchema.safeParse({ ...EMPTY_CONTENT_SLOTS.press, ...section(d.press) });
  const privacy = legalContentSchema.safeParse({ ...EMPTY_CONTENT_SLOTS.privacy, ...section(d.privacy) });
  const terms = legalContentSchema.safeParse({ ...EMPTY_CONTENT_SLOTS.terms, ...section(d.terms) });
  return {
    press: press.success ? press.data : structuredClone(EMPTY_CONTENT_SLOTS.press),
    privacy: privacy.success ? privacy.data : { ...EMPTY_CONTENT_SLOTS.privacy },
    terms: terms.success ? terms.data : { ...EMPTY_CONTENT_SLOTS.terms },
  };
}

const validItem = {
  id: 1, outlet: " Example Gazette ", headline: " A hearth worth travelling for ",
  quote: " Worth travelling for. ", date: "2026-01-10",
  url: "https://example.com/review", published: true,
};
const validAward = { id: 1, name: " Example Award ", body: " Example Body ", year: " 2025 ", published: true };

const cases: [string, unknown][] = [
  ["empty object", {}],
  ["full valid, padded strings trimmed", {
    press: {
      intro: "  Media enquiries welcome.  ", mediaContactName: " Alex ",
      mediaContactEmail: " press@example.com ", mediaContactPhone: " +1 555 010 2030 ",
      factOpened: " March 2024 ", factSeats: " 64 seats ",
      items: [validItem], awards: [validAward], unknownKey: "stripped",
    },
    privacy: { body: "Intro.\n\n## Rights\nDetails.", lastUpdated: " 2026-12-01 " },
    terms: { body: "", lastUpdated: "" },
  }],
  ["intro over 600 after trim rejects press only", {
    press: { intro: ` ${"x".repeat(601)} ` },
    privacy: { body: "Text.", lastUpdated: "2026-12-01" },
  }],
  ["intro exactly 600 after trim accepted", { press: { intro: ` ${"x".repeat(600)} ` } }],
  ["bad media email rejects press", { press: { mediaContactEmail: "not-an-email" } }],
  ["short media phone rejects press", { press: { mediaContactPhone: "123" } }],
  ["item headline under 8 rejects press", { press: { items: [{ ...validItem, headline: "short" }] } }],
  ["item future date rejects press", { press: { items: [{ ...validItem, date: "2999-01-01" }] } }],
  ["item bad url rejects press", { press: { items: [{ ...validItem, url: "example.com" }] } }],
  ["item missing field rejects press", { press: { items: [{ id: 1, outlet: "Gazette" }] } }],
  ["item wrong types reject press", { press: { items: [{ ...validItem, id: "1", published: "yes" }] } }],
  ["award bad year rejects press", { press: { awards: [{ ...validAward, year: "25" }] } }],
  ["items not an array rejects press", { press: { items: {} } }],
  ["legal body without date rejects that section only", {
    privacy: { body: "Text.", lastUpdated: "" },
    terms: { body: "Terms text.", lastUpdated: "2026-12-01" },
  }],
  ["legal date without body rejects", { privacy: { body: "  ", lastUpdated: "2026-12-01" } }],
  ["legal future date rejects", { privacy: { body: "Text.", lastUpdated: "2999-01-01" } }],
  ["legal body over 60000 rejects", { privacy: { body: "x".repeat(60_001), lastUpdated: "2026-12-01" } }],
  ["non-object sections fall back to empty", { press: "nope", privacy: [1], terms: null }],
  ["wrong-typed fields reject section", { press: { intro: 42 }, privacy: { body: 7, lastUpdated: "" } }],
];

describe("content-slots core split (batch 36)", () => {
  it("public chain stays zod-free; media schema loads on submit", () => {
    for (const file of [
      "src/features/content/content-slots-core.ts",
      "src/features/content/use-content-slots.ts",
      "src/features/press/press-page-content.tsx",
      "src/features/legal/legal-page.tsx",
      "src/features/press/media-form.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/from "zod"|from "@\/lib\/validation\/schemas"|from "@\/features\/content\/content-slots"/);
    }
    expect(read("src/features/press/media-form.tsx")).toContain(
      'import("@/features/press/media-schema")',
    );
    // Dashboard write path still validates with the zod schemas.
    expect(read("src/features/content/content-slots.ts")).toContain('from "zod"');
  });

  it.each(cases)("hand parser matches zod oracle: %s", (_name, value) => {
    const raw = JSON.stringify(value);
    expect(parseContentSlots(raw)).toEqual(oracleParse(raw));
  });

  it("corrupt / non-object JSON falls back to empty slots", () => {
    for (const raw of [null, "", "{not json", "[]", '"text"', "42"]) {
      expect(parseContentSlots(raw)).toEqual(oracleParse(raw));
      expect(parseContentSlots(raw)).toEqual(EMPTY_CONTENT_SLOTS);
    }
  });
});
