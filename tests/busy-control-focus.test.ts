import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 45 (2026-12-19 05:00): busy checkbox/select focus drop.
 * Batch 44 fixed the shared Button; the same native-`disabled` pattern
 * remained on non-button controls whose own change starts the busy
 * state: toggling a dashboard checklist item or changing an enquiry
 * pipeline status disabled the focused control, dropping keyboard
 * focus to <body>. They now use aria-disabled + aria-busy with a
 * change guard (controlled value, so a guarded change reverts):
 * focusable, announced unavailable, visuals unchanged. The checkout
 * points toggle likewise: eligibility can flip while it holds focus.
 * Statically disabled controls (sold-out dish, Owner role row, closed
 * day hours) are never focused-then-disabled and stay native.
 */
describe("busy-control focus (batch 45)", () => {
  it("dashboard checklist checkbox never native-disables while busy", () => {
    const src = read("src/app/(dashboard)/dashboard/page.tsx");
    expect(src).not.toContain("disabled={busy !== null}");
    expect(src).toContain("aria-disabled={busy !== null || undefined}");
    expect(src).toContain("if (busy !== null) return; changeChecklist(item, e.target.checked);");
  });

  it("enquiries pipeline select never native-disables while busy", () => {
    const src = read("src/app/(dashboard)/dashboard/enquiries/page.tsx");
    expect(src).toContain("aria-disabled={busy !== null || undefined}");
    expect(src).toContain("if (busy !== null) return;");
    expect(src).not.toMatch(/<SelectInput[^>]*\sdisabled=\{busy/);
  });

  it("checkout points toggle is aria-disabled, guarded, same visuals", () => {
    const src = read("src/features/checkout/checkout-form.tsx");
    expect(src).toContain("aria-disabled={!totals.pointsEligible || undefined}");
    expect(src).toContain("if (!totals.pointsEligible) return; void togglePoints();");
    expect(src).toContain("aria-disabled:cursor-not-allowed aria-disabled:opacity-50");
    expect(src).not.toContain("disabled={!totals.pointsEligible}");
  });
});
