import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return tsxFiles(full);
    return name.endsWith(".tsx") ? [full] : [];
  });
}

/**
 * QA batch 46 (2026-12-19 05:30): 200% zoom / WCAG 1.4.12 text-spacing
 * reflow. Buttons/badges/fields already use min-h-* (grow with enlarged
 * text), the only line-clamp is the decorative gift-card preview message
 * (full text stays in its form field), and nowrap is short labels only.
 * Real defects: nine table wrappers used overflow-hidden, so at 200%
 * zoom or with letter/word spacing applied the wide columns were
 * clipped with no way to reach them (body is overflow-x: clip) —
 * staff/data-table already used overflow-x-auto. The account ledger
 * and gift-card history tables had no scroll wrapper at all. The
 * desktop navbar row (7 nowrap links + logo + actions) could not wrap,
 * so enlarged spacing clipped links at the 1100px nav breakpoint.
 * Fixes are reflow-only: visuals at default settings are unchanged.
 */
describe("text-spacing / zoom reflow (batch 46)", () => {
  it("no table sits in an overflow-hidden wrapper anywhere in src", () => {
    for (const file of tsxFiles(path.join(root, "src"))) {
      const src = readFileSync(file, "utf8");
      expect(src, path.relative(root, file)).not.toMatch(
        /overflow-hidden[^"]*">\s*<table/,
      );
    }
  });

  it("every table wrapper scrolls horizontally instead of clipping", () => {
    const wrappers: Array<[string, string]> = [
      ["src/app/(dashboard)/dashboard/reports/page.tsx", "hidden overflow-x-auto rounded-md"],
      ["src/app/(dashboard)/dashboard/reservations/page.tsx", "hidden overflow-x-auto rounded-md"],
      ["src/app/(dashboard)/dashboard/customers/page.tsx", "hidden overflow-x-auto rounded-md"],
      ["src/app/(dashboard)/dashboard/settings/page.tsx", "hidden overflow-x-auto rounded-md"],
      ["src/app/(dashboard)/dashboard/menu-management/page.tsx", "hidden overflow-x-auto rounded-md"],
      ["src/app/(dashboard)/dashboard/content/page.tsx", "hidden overflow-x-auto rounded-lg"],
      ["src/app/(dashboard)/dashboard/finance/page.tsx", "hidden overflow-x-auto rounded-lg"],
      ["src/features/visit/visit.tsx", "overflow-x-auto rounded-lg border border-line"],
      ["src/app/(public)/page.tsx", "mt-4 overflow-x-auto rounded-lg"],
      ["src/app/(account)/account/page.tsx", "hidden overflow-x-auto sm:block"],
      ["src/features/gift-cards/balance-check.tsx", "mt-4 overflow-x-auto"],
    ];
    for (const [file, cls] of wrappers) expect(read(file), file).toContain(cls);
  });

  it("desktop navbar wraps instead of clipping enlarged links", () => {
    const src = read("src/components/shared/navbar.tsx");
    expect(src).toContain("flex min-h-[72px] flex-wrap items-center");
    expect(src).toContain("hidden flex-wrap items-center justify-center gap-1 nav:flex");
  });
});
