import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 44 (2026-12-19 04:30): busy-submit focus drop. The shared
 * Button native-disabled itself while loading/disabled, so a keyboard
 * user who submitted a form (or clicked a dashboard row action) lost
 * focus to <body> the moment the busy state began. Button now uses
 * aria-disabled + a click guard: focusable, announced unavailable,
 * activation (incl. implicit Enter submission, which fires click on
 * the submit button) is a no-op, visuals unchanged.
 */
describe("busy-submit focus: shared Button (batch 44)", () => {
  const src = read("src/components/ui/button.tsx");

  it("never renders native disabled on the button element", () => {
    expect(src).not.toMatch(/<button[^>]*\sdisabled=/);
    expect(src).toContain("aria-disabled={unavailable || undefined}");
    expect(src).toContain("const unavailable = Boolean(disabled || loading);");
  });

  it("activation while unavailable is a guarded no-op", () => {
    expect(src).toContain("if (unavailable) { e.preventDefault(); return; }");
    expect(src).toContain("onClick?.(e);");
    expect(src).toContain("onClick={handleClick}");
  });

  it("loading is announced busy and visuals match the old disabled state", () => {
    expect(src).toContain("aria-busy={loading || undefined}");
    expect(src).toContain("pointer-events-none cursor-not-allowed opacity-60");
    expect(src).not.toContain("tabIndex");
  });
});

describe("busy-submit focus: busy call sites keep their props (batch 44)", () => {
  it("money-flow submits still pass loading (now focus-safe)", () => {
    expect(read("src/features/checkout/checkout-form.tsx")).toContain("loading={submitting}");
    expect(read("src/features/reservations/reservation-wizard.tsx")).toContain("loading={submitting}");
    expect(read("src/features/gift-cards/gift-card-wizard.tsx")).toContain("loading={submitting}");
    expect(read("src/features/home/newsletter-form.tsx")).toContain("loading={submitting}");
  });

  it("dashboard row actions still pass busy disabled (now focus-safe)", () => {
    expect(read("src/app/(dashboard)/dashboard/orders/page.tsx")).toContain("disabled={busy !== null}");
    expect(read("src/app/(dashboard)/dashboard/reservations/page.tsx")).toContain("disabled={busy !== null}");
    expect(read("src/features/dashboard/live-orders.tsx")).toContain("disabled={busy !== null}");
  });
});
