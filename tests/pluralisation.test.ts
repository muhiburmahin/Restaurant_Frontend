import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countLabel } from "../src/lib/format";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 50 (2026-12-19 07:30): pluralisation sweep. Dynamic counts
 * rendered a fixed plural noun, so reachable values read "1 items",
 * "1 guests" (Chef's Counter party of one), "1 minutes", "1 dishes",
 * "(1 days)" for a one-day report range, "Only 1 seats left".
 * Fix: shared countLabel() in lib/format applied at those sites;
 * counts that can never be 1 (catering min 10, bulk cards min 10)
 * and "1 of 12 photos" shapes were left alone.
 */
describe("pluralisation (batch 50)", () => {
  it("countLabel singularises only exactly 1", () => {
    expect(countLabel(1, "guest")).toBe("1 guest");
    expect(countLabel(0, "guest")).toBe("0 guests");
    expect(countLabel(2, "guest")).toBe("2 guests");
    expect(countLabel(1, "dish", "dishes")).toBe("1 dish");
    expect(countLabel(12, "dish", "dishes")).toBe("12 dishes");
  });

  it.each([
    ["src/app/(account)/account/page.tsx", 'countLabel(added, "item")'],
    ["src/app/(account)/account/page.tsx", 'countLabel(b.partySize, "guest")'],
    ["src/app/(dashboard)/dashboard/reports/page.tsx", 'countLabel(days, "day")'],
    ["src/app/(dashboard)/dashboard/reservations/page.tsx", 'countLabel(r.partySize, "guest")'],
    ["src/app/(dashboard)/dashboard/customers/page.tsx", 'countLabel(shown.length, "customer")'],
    ["src/app/(dashboard)/dashboard/page.tsx", 'countLabel(res.data.walkInWaitMinutes, "minute")'],
    ["src/features/menu/menu-browser.tsx", 'countLabel(dishes.length, "dish", "dishes")'],
    ["src/features/reservations/reservation-wizard.tsx", 'countLabel(slot.seatsLeft, "seat")'],
    ["src/features/reservations/waitlist-form.tsx", 'countLabel(quotedWait, "minute")'],
    ["src/features/checkout/checkout-form.tsx", 'countLabel(confirmation.etaMinutes, "minute")'],
    ["src/features/checkout/checkout-form.tsx", 'countLabel(newBalance, "point")'],
    ["src/features/faq/faq-explorer.tsx", 'countLabel(allFaqs.length, "question")'],
  ])("%s uses %s", (file, needle) => {
    expect(read(file)).toContain(needle);
  });

  it("the fixed sites no longer interpolate a bare plural noun", () => {
    const bare = [
      ["src/app/(account)/account/page.tsx", "${added} items"],
      ["src/app/(dashboard)/dashboard/reports/page.tsx", "(${days} days)"],
      ["src/features/menu/menu-browser.tsx", "${dishes.length} dishes"],
      ["src/features/reservations/reservation-wizard.tsx", "{slot.seatsLeft} seats left"],
      ["src/features/checkout/checkout-form.tsx", "${confirmation.etaMinutes} minutes"],
    ] as const;
    for (const [file, needle] of bare) expect(read(file)).not.toContain(needle);
  });
});
