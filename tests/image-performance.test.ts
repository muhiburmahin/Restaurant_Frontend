import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 33 (2026-12-18 23:00): image performance audit, prod build +
 * throttled headless Chromium (home/menu/gallery/about, 390 + 1440).
 * Defects found in the browser and fixed; these guards keep them from
 * regressing. Browser evidence: qa-batch33-images/ (qa.mjs/qa2.mjs,
 * metrics*.json, SUMMARY.md).
 */
describe("image performance audit guards", () => {
  it("menu params come from the server page, not useSearchParams (CSR bailout)", () => {
    const browser = read("src/features/menu/menu-browser.tsx");
    // useSearchParams forced SSR to ship only the skeleton: the LCP dish
    // image started after hydration and the filter bar shifted (CLS).
    expect(browser).not.toContain("useSearchParams()");
    expect(browser).toContain("initialCategory");
    const page = read("src/app/(public)/menu/page.tsx");
    expect(page).toContain("searchParams");
    expect(page).toContain("initialCategory={one(params.category)}");
  });

  it("LCP images are eager + high priority; only the first card/photo", () => {
    expect(read("src/features/menu/menu-browser.tsx")).toContain("eager={i === 0}");
    expect(read("src/features/gallery/gallery-grid.tsx")).toContain(
      'i === 0 ? { loading: "eager" as const, fetchPriority: "high" as const }',
    );
    expect(read("src/features/menu/dish-detail.tsx")).toContain(
      'loading="eager" fetchPriority="high"',
    );
  });

  it("hero images use preload + fetchPriority, not deprecated priority", () => {
    for (const page of [
      "src/app/(public)/page.tsx",
      "src/app/(public)/reservations/page.tsx",
      "src/app/(public)/waitlist/page.tsx",
      "src/app/(public)/gift-cards/page.tsx",
      "src/app/(public)/private-dining/page.tsx",
      "src/app/(public)/about/page.tsx",
    ]) {
      const src = read(page);
      expect(src, page).toContain("preload");
      expect(src, page).toContain('fetchPriority="high"');
      expect(src, page).not.toMatch(/\bpriority\b/);
    }
  });

  it("image widths close the 1200->1920 and 384->640 oversize gaps", () => {
    const config = read("next.config.ts");
    expect(config).toContain("1440");
    expect(config).toContain("imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 480]");
  });

  it("dashboard preview/thumb images declare sizes", () => {
    const content = read("src/app/(dashboard)/dashboard/content/page.tsx");
    expect(content.match(/sizes="\(max-width: 1024px\) 100vw, 560px"/g)).toHaveLength(2);
    expect(content).toContain('sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 400px"');
  });
});
