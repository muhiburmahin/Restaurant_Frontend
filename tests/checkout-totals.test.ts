import { describe, expect, it } from "vitest";
import { computeTotals } from "@/features/checkout/totals";

const base = {
  cartSubtotal: 100,
  promoApplied: false,
  orderType: "pickup" as const,
  tipChoice: null,
  customTip: "",
  giftApplied: false,
  redeemPoints: false,
};

describe("checkout totals stacking (promo → gift → points)", () => {
  it("nothing pre-selected means no tip", () => {
    const t = computeTotals(base);
    expect(t.tip).toBe(0);
    expect(t.tax).toBe(8.88); // 100 × 8.875% rounded to cent
    expect(t.total).toBe(108.88);
  });

  it("promo applies before tax; tip base is pre-promo subtotal", () => {
    const t = computeTotals({ ...base, promoApplied: true, tipChoice: 15 });
    expect(t.promo).toBe(10);
    expect(t.afterPromo).toBe(90);
    expect(t.tax).toBe(7.99); // 90 × 8.875%
    expect(t.tip).toBe(15); // 15% of 100, not of 90
    expect(t.total).toBe(112.99);
  });

  it("gift card caps at amount due, points cap at remainder, never negative", () => {
    const t = computeTotals({
      ...base, cartSubtotal: 30, giftApplied: true, redeemPoints: true,
    });
    // due = 30 + 2.66 tax = 32.66; gift 25, points min(25, 7.66)
    expect(t.gift).toBe(25);
    expect(t.points).toBe(7.66);
    expect(t.total).toBe(0);
  });

  it("points are ineligible below the $25 after-promo floor", () => {
    const t = computeTotals({ ...base, cartSubtotal: 20, redeemPoints: true });
    expect(t.pointsEligible).toBe(false);
    expect(t.points).toBe(0);
  });

  it("free delivery threshold is judged after promo", () => {
    const under = computeTotals({
      ...base, cartSubtotal: 65, promoApplied: true, orderType: "delivery",
    });
    expect(under.afterPromo).toBe(58.5);
    expect(under.delivery).toBe(4.95);
    const over = computeTotals({ ...base, orderType: "delivery" });
    expect(over.delivery).toBe(0);
  });

  it("custom tip parses safely and never goes negative", () => {
    expect(computeTotals({ ...base, tipChoice: "custom", customTip: "5.50" }).tip).toBe(5.5);
    expect(computeTotals({ ...base, tipChoice: "custom", customTip: "-3" }).tip).toBe(0);
    expect(computeTotals({ ...base, tipChoice: "custom", customTip: "abc" }).tip).toBe(0);
    expect(computeTotals({ ...base, tipChoice: "none" }).tip).toBe(0);
  });
});
