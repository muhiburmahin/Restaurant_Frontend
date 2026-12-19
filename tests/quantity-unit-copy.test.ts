import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countLabel, formatNumber, formatPoints } from "../src/lib/format";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 65 (2026-12-19 15:00): quantity/unit copy sweep.
 * Loyalty balances rendered raw ("1842 pts" beside grouped counts
 * elsewhere, "NaN pts" for a non-finite backend value) across the
 * loyalty page, account, customers, finance ledger and checkout.
 * Fix: formatPoints() at all those sites; formatNumber/countLabel
 * render "—" for non-finite instead of "NaN"/"Infinity".
 */
describe("quantity/unit copy sweep (batch 65)", () => {
  it("formatPoints groups and never renders NaN/Infinity", () => {
    expect(formatPoints(717)).toBe("717 pts");
    expect(formatPoints(1842)).toBe("1,842 pts");
    expect(formatPoints(Number.NaN)).toBe("— pts");
    expect(formatPoints(Number.POSITIVE_INFINITY)).toBe("— pts");
  });

  it("formatNumber and countLabel guard non-finite counts", () => {
    expect(formatNumber(Number.NaN)).toBe("—");
    expect(formatNumber(-1234)).toBe("-1,234");
    expect(countLabel(Number.NaN, "point")).toBe("— points");
    expect(countLabel(1, "point")).toBe("1 point");
  });

  it("no raw pts interpolation remains in the swept pages", () => {
    for (const rel of [
      "src/app/(public)/loyalty/page.tsx",
      "src/app/(account)/account/page.tsx",
      "src/app/(dashboard)/dashboard/customers/page.tsx",
      "src/app/(dashboard)/dashboard/finance/page.tsx",
      "src/features/checkout/checkout-form.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).not.toMatch(/\$\{[^}]+\} pts|\{[^}]+\} pts/);
      expect(src, rel).toContain("formatPoints(");
    }
  });
});
