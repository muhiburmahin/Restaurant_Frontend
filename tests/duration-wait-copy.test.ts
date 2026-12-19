import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { durationMinutes, formatMinuteRange, formatMinutes } from "../src/lib/format";
import { mapWaitlistEntry } from "../src/features/dashboard/admin-api";
import { mapLookedUpWaitlist } from "../src/features/account/account-api";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 66 (2026-12-19 15:30): duration/wait-time copy sweep.
 * Backend durations were interpolated raw, so a float or negative
 * value rendered "12.345678 min" / "-5 min" (walk-in wait, prep,
 * quoted wait), a reversed wait range rendered as-is, checkout ETA
 * trusted prepMinutes unchecked, and enquiries could show negative
 * waiting hours. Fix: durationMinutes/formatMinutes/formatMinuteRange
 * at all those sites; missing wait stays "—", a real 0 stays "0 min".
 */
describe("duration/wait-time copy sweep (batch 66)", () => {
  it("durationMinutes rounds floats and rejects negative/non-finite", () => {
    expect(durationMinutes(25)).toBe(25);
    expect(durationMinutes(12.345678)).toBe(12);
    expect(durationMinutes(0)).toBe(0);
    expect(durationMinutes(-5)).toBeNull();
    expect(durationMinutes(Number.NaN)).toBeNull();
    expect(durationMinutes(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("formatMinutes keeps the design form and never renders raw floats", () => {
    expect(formatMinutes(25)).toBe("25 min");
    expect(formatMinutes(12.6)).toBe("13 min");
    expect(formatMinutes(-1)).toBe("— min");
  });

  it("formatMinuteRange collapses, swaps reversed bounds, rejects invalid", () => {
    expect(formatMinuteRange(5, 10)).toBe("5–10 minutes");
    expect(formatMinuteRange(10, 5)).toBe("5–10 minutes");
    expect(formatMinuteRange(1, 1)).toBe("1 minute");
    expect(formatMinuteRange(-5, 10)).toBeNull();
  });

  it("waitlist mappers normalise backend waits, missing stays unknown", () => {
    expect(mapWaitlistEntry({ estimatedWaitMinutes: { max: 12.6 } }).quotedWait).toBe("13 min");
    expect(mapWaitlistEntry({ estimatedWaitMinutes: { max: 0 } }).quotedWait).toBe("0 min");
    expect(mapWaitlistEntry({}).quotedWait).toBe("—");
    expect(mapWaitlistEntry({ estimatedWaitMinutes: { max: -5 } }).quotedWait).toBe("—");
    expect(mapLookedUpWaitlist({ estimatedWaitMinutes: { min: 4.6, max: 9.6 } })
      .estimatedWaitMinutes).toEqual({ min: 5, max: 10 });
    expect(mapLookedUpWaitlist({ estimatedWaitMinutes: { min: 5, max: -1 } })
      .estimatedWaitMinutes).toBeNull();
  });

  it("no raw minute interpolation remains at the swept sites", () => {
    for (const rel of [
      "src/app/(public)/page.tsx",
      "src/features/home/hero-status.tsx",
      "src/features/visit/visit.tsx",
      "src/app/(dashboard)/dashboard/page.tsx",
      "src/features/reservations/waitlist-form.tsx",
      "src/features/orders/track-form.tsx",
    ]) {
      expect(read(rel), rel).not.toMatch(/\{[^}]+\} min\b|\.min\}–/);
    }
    expect(read("src/features/checkout/checkout-form.tsx"))
      .toContain("durationMinutes(data.prepMinutes");
  });
});
