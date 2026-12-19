import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countLabel, formatNumber } from "../src/lib/format";
import { depositLabel } from "../src/features/dashboard/admin-api";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 53 (2026-12-19 09:00): currency/number locale sweep.
 * Finance loyalty stats used bare toLocaleString() (viewer locale —
 * server/client renders can disagree, "1,234" vs "1.234"), the
 * customer timeline and deposit label hand-built "$" + toFixed(2)
 * with no thousands grouping ("$1234.56", "$-25"), and countLabel
 * rendered large counts ungrouped. Fix: shared formatNumber()
 * (en-US) in lib/format, moneyExact() for timeline amounts.
 */
describe("number locale (batch 53)", () => {
  it("formatNumber groups in en-US regardless of viewer locale", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatNumber(-1234)).toBe("-1,234");
  });

  it("countLabel groups large counts, keeps singular at 1", () => {
    expect(countLabel(1, "guest")).toBe("1 guest");
    expect(countLabel(12000, "point")).toBe("12,000 points");
  });

  it("depositLabel groups thousands and keeps whole-dollar shape", () => {
    expect(depositLabel("UNPAID", 200)).toBe("Due $200");
    expect(depositLabel("UNPAID", 1250)).toBe("Due $1,250");
    expect(depositLabel("DEPOSIT_HELD", 1250.5)).toBe("Pre-authorised $1,250.50");
  });

  it("no locale-less toLocaleString() remains in src", () => {
    const finance = read("src/app/(dashboard)/dashboard/finance/page.tsx");
    expect(finance).not.toContain(".toLocaleString()");
    expect(finance).toContain("formatNumber(loyaltyRedeemed + loyaltyExpired)");
  });

  it("customer timeline uses grouped money/points", () => {
    const api = read("src/features/admin/api.ts");
    expect(api).toContain("moneyExact(o.totalCents / 100)");
    expect(api).toContain("formatNumber(t.points)");
    expect(api).not.toContain("toFixed(2)} · ${o.status");
  });
});
