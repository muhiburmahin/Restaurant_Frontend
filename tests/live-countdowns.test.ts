import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 41 (2026-12-19 03:00): per-second countdowns sat inside
 * polite live regions, so screen readers announced every tick for up
 * to 10 minutes; the dashboard reservations page also re-rendered
 * every second even with no hold on screen.
 */
describe("countdown announcements (batch 41)", () => {
  it("waitlist hold timer is not a live region; milestones announce instead", () => {
    const form = read("src/features/reservations/waitlist-form.tsx");
    expect(form).not.toContain('<strong aria-live="polite">{holdLabel}</strong>');
    expect(form).toContain('role="timer"');
    expect(form).toContain("holdMilestone");
    expect(form).toContain('<span className="sr-only" aria-live="polite">{holdMilestone}</span>');
  });

  it("verify-email resend countdown carries no live role", () => {
    const page = read("src/app/(auth)/verify-email/page.tsx");
    expect(page).not.toMatch(/role="status"[^>]*>\s*Resend available in/);
    expect(page).toContain("Resend available in {countdown}s");
  });

  it("dashboard reservations ticks only while a hold is active", () => {
    const page = read("src/app/(dashboard)/dashboard/reservations/page.tsx");
    expect(page).toContain("hasActiveHold");
    // Batch 67: one clock read for an expired hold, ticking only
    // while a hold is still live.
    expect(page).toContain("if (!hasAnyHold) return;");
    expect(page).toContain("if (!hasActiveHold) return;");
    expect(page).toContain("}, [hasAnyHold, hasActiveHold]);");
  });
});
