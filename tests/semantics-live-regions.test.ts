import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 35 (2026-12-19 00:00): screen-reader semantics spot check —
 * toasts + wizard errors, prod build + headless Chromium. Landmarks and
 * headings were already clean (single h1/main, labelled navs, 0 heading
 * skips on /, /reservations, /gift-cards, /menu, /login, /dashboard).
 * Defects proven in the browser (qa-batch35-semantics/metrics-pre.json)
 * and fixed; these guards keep them from regressing.
 */
describe("toast announcements (batch 35)", () => {
  const toast = read("src/components/ui/toast.tsx");

  it("announces through persistent sr-only live regions, not a role inserted with the toast", () => {
    // A live region created together with its first message is announced
    // unreliably; both channels must exist in the DOM from first render.
    expect(toast).toContain('<div aria-live="polite" aria-atomic="true" className="sr-only">');
    expect(toast).toContain('<div aria-live="assertive" aria-atomic="true" className="sr-only">');
    // Visual toast carries no live role, so it cannot double-announce.
    expect(toast).not.toContain('role={t.kind === "error" ? "alert" : "status"}');
  });

  it("dismiss buttons name the notification they dismiss", () => {
    // Up to 3 stacked toasts all read "Dismiss" before the fix.
    expect(toast).toContain("aria-label={`Dismiss notification: ${t.message}`}");
  });
});

describe("wizard step + group-error semantics (batch 35)", () => {
  it("both wizards mark the current step with aria-current=step", () => {
    // Checkout/track already did; reservation + gift wizards showed the
    // current step by bold text only.
    for (const file of [
      "src/features/reservations/reservation-wizard.tsx",
      "src/features/gift-cards/gift-card-wizard.tsx",
    ]) {
      expect(read(file), file).toContain('aria-current={step === i + 1 ? "step" : undefined}');
    }
  });

  it("reservation group errors are described-by their focus target", () => {
    const wizard = read("src/features/reservations/reservation-wizard.tsx");
    // Error focus lands on #area / #slotTime divs: they need a role, a
    // name and the error as description, or focus announces nothing.
    expect(wizard).toContain('aria-describedby={errors.area ? "area-error" : undefined}');
    expect(wizard).toContain('<p id="area-error" role="alert"');
    expect(wizard).toContain('aria-describedby={errors.guests ? "guests-error" : undefined}');
    expect(wizard).toContain('<p id="guests-error" role="alert"');
    expect(wizard).toContain('aria-label="Available times"');
    expect(wizard).toContain('aria-describedby={errors.slotTime ? "slotTime-error" : undefined}');
    expect(wizard).toContain('<p id="slotTime-error" role="alert"');
  });

  it("gift-card group errors are described-by their focus target", () => {
    const wizard = read("src/features/gift-cards/gift-card-wizard.tsx");
    expect(wizard).toContain('aria-describedby={errors.amount ? "customAmount-error" : undefined}');
    expect(wizard).toContain('aria-describedby={errors.designId ? "designId-error" : undefined}');
    expect(wizard).toContain('<p id="designId-error" role="alert"');
    expect(wizard).toContain('aria-describedby={errors.quantity ? "quantity-error" : undefined}');
    expect(wizard).toContain('<p id="quantity-error" role="alert"');
  });

  it("waitlist party-size error is described-by its group", () => {
    const form = read("src/features/reservations/waitlist-form.tsx");
    expect(form).toContain('aria-describedby={errors.partySize ? "partySize-error" : undefined}');
    expect(form).toContain('<p id="partySize-error" role="alert"');
  });
});
