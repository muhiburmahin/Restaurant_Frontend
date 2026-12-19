import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatPercent } from "../src/lib/format";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 64 (2026-12-19 14:30): percent-display sweep, part 2.
 * Batch 54 fixed the headline percents, but raw interpolations remained
 * where a backend float or a division reaches the owner UI: report
 * channel share + dish margin (the PDF already used formatPercent),
 * review distribution share, menu-management margin (a $0-price dish
 * with a cost rendered "-Infinity% margin"), and promo percent
 * (backend percentOff float noise in the badge/toast).
 * Fix: formatPercent() at all those sites; non-finite -> "—%".
 */
describe("percent display sweep (batch 64)", () => {
  it("non-finite percents never render as Infinity/NaN", () => {
    expect(formatPercent(Number.POSITIVE_INFINITY, 0)).toBe("—%");
    expect(formatPercent(Number.NEGATIVE_INFINITY, 0)).toBe("—%");
    expect(formatPercent(((0 - 5) / 0) * 100, 0)).toBe("—%");
    expect(formatPercent(62.5000000001, 0)).toBe("63%");
    expect(formatPercent(12.5)).toBe("12.5%");
  });

  it("reports page routes channel share and margin through formatPercent", () => {
    const page = read("src/app/(dashboard)/dashboard/reports/page.tsx");
    expect(page).not.toContain("{d.margin}%");
    expect(page).toContain("formatPercent(d.margin, 0)");
    expect(page).toContain("formatPercent((c.value / data.revenue) * 100, 0)");
  });

  it("reviews, menu-management and operations have no raw percent", () => {
    const reviews = read("src/app/(dashboard)/dashboard/reviews/page.tsx");
    expect(reviews).toContain("formatPercent(total ? (d.count / total) * 100 : 0, 0)");

    const menu = read("src/app/(dashboard)/dashboard/menu-management/page.tsx");
    expect(menu).not.toContain("Math.round(((d.price - d.costPrice) / d.price) * 100)");
    expect(menu).toContain("formatPercent(((d.price - d.costPrice) / d.price) * 100, 0)");

    const ops = read("src/app/(dashboard)/dashboard/operations/page.tsx");
    expect(ops).not.toContain("{p.percent}% off");
    expect(ops).toContain("{formatPercent(p.percent)} off");
    expect(ops).toContain("${formatPercent(parsed.data.percent, 0)} off");
  });
});
