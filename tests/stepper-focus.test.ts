import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 43 (2026-12-19 04:00): stepper / disabled-at-bound focus
 * drop. A native `disabled` button that is focused when it reaches its
 * bound drops keyboard focus to <body>, so the next Tab restarts at the
 * page top. BoundButton uses aria-disabled + a click guard instead:
 * focusable at the bound, announced as unavailable, activation a no-op,
 * same opacity/cursor styling via aria-disabled: variants.
 */
describe("stepper focus: BoundButton pattern (batch 43)", () => {
  const src = read("src/components/ui/bound-button.tsx");

  it("never renders native disabled; aria-disabled only at the bound", () => {
    expect(src).toContain("aria-disabled={atBound || undefined}");
    expect(src).not.toMatch(/(?<!aria-)disabled=\{/);
    expect(src).toContain('Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled" | "aria-disabled">');
  });

  it("click at the bound is a guarded no-op; otherwise the handler runs", () => {
    expect(src).toContain("if (atBound) { e.preventDefault(); return; }");
    expect(src).toContain("onClick?.(e);");
  });

  it("keeps the not-allowed cursor affordance without leaving tab order", () => {
    expect(src).toContain("aria-disabled:cursor-not-allowed");
    expect(src).not.toContain("tabIndex");
  });
});

describe("stepper focus: every bound site uses BoundButton (batch 43)", () => {
  const sites: Array<[string, string[]]> = [
    ["src/features/public-content/shared.tsx", ["atBound={value <= min}", "atBound={value >= max}"]],
    ["src/features/menu/dish-detail.tsx", ["atBound={qty <= 1}", "atBound={qty >= 20}"]],
    ["src/features/reservations/waitlist-form.tsx", ["atBound={partySize <= 1}", "atBound={partySize >= 12}"]],
    ["src/features/reservations/reservation-wizard.tsx", ["atBound={guests <= 1}", "atBound={guests >= 12}"]],
    ["src/features/gift-cards/gift-card-wizard.tsx", ["atBound={quantity <= 1}", "atBound={quantity >= 20}"]],
    ["src/features/gift-cards/corporate.tsx", ["atBound={quantity <= 10}", "atBound={quantity >= 1000}"]],
    ["src/features/home/quick-reserve-panel.tsx", ["atBound={guests <= 1}", "atBound={guests >= RESTAURANT.maxOnlinePartySize}"]],
    ["src/app/(dashboard)/dashboard/page.tsx", ["atBound={wait <= 0 || busy !== null}", "atBound={wait >= 120 || busy !== null}"]],
    ["src/features/dashboard/data-table.tsx", ["atBound={!table.getCanPreviousPage()}", "atBound={!table.getCanNextPage()}"]],
    ["src/app/(auth)/verify-email/page.tsx", ["atBound={resending}"]],
  ];

  it.each(sites)("%s pins its bounds and drops native disabled steppers", (file, bounds) => {
    const src = read(file);
    expect(src).toContain('from "@/components/ui/bound-button"');
    for (const bound of bounds) expect(src).toContain(bound);
    // No stepper/pagination button in these files may reintroduce a
    // bound-driven native disabled (sold-out/submit states excluded).
    expect(src).not.toMatch(/disabled=\{[^}]*(<=|>=|getCan(Previous|Next)Page|resending)/);
    // Bound styling moved to the aria-disabled variant, same opacity.
    expect(src).toContain("aria-disabled:opacity-");
    expect(src).not.toMatch(/(?<!aria-)disabled:opacity-(40|50|60)/);
  });

  it("bounds, labels and handlers are unchanged at the sites", () => {
    expect(read("src/features/reservations/waitlist-form.tsx")).toContain('id="partySize" aria-label="Remove one guest"');
    expect(read("src/features/reservations/reservation-wizard.tsx")).toContain('id="guests" aria-label="Remove one guest"');
    expect(read("src/features/gift-cards/gift-card-wizard.tsx")).toContain('id="quantity" aria-label="One fewer card"');
    expect(read("src/features/home/quick-reserve-panel.tsx")).toContain('id="quick-guests"');
    expect(read("src/features/dashboard/data-table.tsx")).toContain('buttonVariants({ variant: "secondary", size: "sm" })');
  });
});

describe("stepper focus: audited non-defects stay as judged (batch 43)", () => {
  it("cart qty has no bound/disabled; row removal recapture (batch 42) covers focus", () => {
    const src = read("src/features/cart/cart-drawer.tsx");
    expect(src).not.toContain("disabled={");
    expect(src).toContain("active === document.body");
  });

  it("checkout qty plus caps silently at 20; aria-disabled announces the bound, visuals unchanged", () => {
    const src = read("src/features/checkout/checkout-form.tsx");
    expect(src).toContain("aria-disabled={item.qty >= 20 || undefined}");
    expect(src).toContain("Math.min(20, item.qty + 1)");
  });

  it("statically disabled sold-out buttons stay native (never focused-then-disabled)", () => {
    expect(read("src/features/menu/dish-detail.tsx")).toContain("disabled={dish.isSoldOut}");
    expect(read("src/features/menu/dish-add-button.tsx")).toContain("disabled={dish.isSoldOut}");
  });
});
