import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatDeltaPercent, formatPercent } from "../src/lib/format";
import { mapReportsToReportData } from "../src/features/reports/api";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 54 (2026-12-19 09:30): percent-format sweep. The reports
 * delta rendered "▲" unconditionally (a fall read "▲ -12%") and was
 * labelled as a revenue delta though it measures commission saved;
 * backend no-show/repeat percents interpolated raw floats
 * ("12.345678%"); the CSV marketplace rate interpolated rate * 100
 * raw (float noise at other rates); tax labels padded "8.500%".
 * Fix: shared formatPercent()/formatDeltaPercent() in lib/format.
 */
describe("percent format (batch 54)", () => {
  it("formatPercent trims zeros and absorbs float noise", () => {
    expect(formatPercent(25)).toBe("25%");
    expect(formatPercent(0.29 * 100)).toBe("29%");
    expect(formatPercent(2.9)).toBe("2.9%");
    expect(formatPercent(12.345678)).toBe("12.3%");
    expect(formatPercent(38)).toBe("38%");
    expect(formatPercent(8.875, 3)).toBe("8.875%");
    expect(formatPercent(8.5, 3)).toBe("8.5%");
    expect(formatPercent(Number.NaN)).toBe("—%");
  });

  it("formatDeltaPercent points the arrow the honest way", () => {
    expect(formatDeltaPercent(12)).toBe("▲ 12%");
    expect(formatDeltaPercent(-12)).toBe("▼ 12%");
    expect(formatDeltaPercent(0)).toBe("0%");
  });

  it("backend report percents are rounded, not raw floats", () => {
    const data = mapReportsToReportData({
      revenue: null,
      reservations: { noShowRatePercent: 3.14159 },
      customers: { repeatGuestPercent: 38.25 },
      giftCards: null,
      payments: null,
      previousRevenue: null,
    }, 30);
    expect(data.noShowRate).toBe("3.1%");
    expect(data.repeatGuests).toBe("38.3%");
  });

  it("reports page has no unconditional up arrow or raw rate", () => {
    const page = read("src/app/(dashboard)/dashboard/reports/page.tsx");
    expect(page).not.toContain("▲ ${data.deltaPct}");
    expect(page).not.toContain("▲ {data.deltaPct}");
    expect(page).not.toContain("${RESTAURANT.commissionRate * 100}%");
    expect(page).toContain("formatDeltaPercent(data.deltaPct)");
    expect(page).toContain("commission saved vs previous period");
  });

  it("checkout tax label trims padded zeros", () => {
    const checkout = read("src/features/checkout/checkout-form.tsx");
    expect(checkout).not.toContain("toFixed(3)}%");
    expect(checkout).toContain("formatPercent(quote.taxRatePercent, 3)");
  });
});
