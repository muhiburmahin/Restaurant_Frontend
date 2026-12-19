import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatCountdown, holdRemainingSeconds } from "../src/lib/format";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 67 (2026-12-19 16:00): countdown/hold-timer copy sweep.
 * The dashboard ticked every second forever for an already-expired
 * or unparseable hold and showed "hold ends in 0:00"; /track told
 * guests "we are holding your table until <past time>" and rendered
 * a raw invalid expiry; the waitlist timer duplicated m:ss maths.
 * Fix: formatCountdown/holdRemainingSeconds in lib/format at all
 * those sites; expired holds say so, invalid expiries are omitted.
 */
describe("countdown/hold-timer copy sweep (batch 67)", () => {
  it("formatCountdown keeps m:ss, adds hours, never goes negative/NaN", () => {
    expect(formatCountdown(600)).toBe("10:00");
    expect(formatCountdown(545)).toBe("9:05");
    expect(formatCountdown(3723)).toBe("1:02:03");
    expect(formatCountdown(0.2)).toBe("0:01");
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(-65)).toBe("0:00");
    expect(formatCountdown(Number.NaN)).toBe("0:00");
  });

  it("holdRemainingSeconds: live, expired, missing and invalid", () => {
    const now = Date.parse("2026-12-19T16:00:00.000Z");
    expect(holdRemainingSeconds("2026-12-19T16:09:30.400Z", now)).toBe(571);
    expect(holdRemainingSeconds("2026-12-19T15:59:00.000Z", now)).toBe(0);
    expect(holdRemainingSeconds(null, now)).toBeNull();
    expect(holdRemainingSeconds(undefined, now)).toBeNull();
    expect(holdRemainingSeconds("not-a-date", now)).toBeNull();
    expect(holdRemainingSeconds("2026-12-19T16:09:30.000Z", Number.NaN)).toBeNull();
  });

  it("no hand-rolled m:ss countdown remains at the swept sites", () => {
    for (const rel of [
      "src/features/reservations/waitlist-form.tsx",
      "src/app/(dashboard)/dashboard/reservations/page.tsx",
    ]) {
      expect(read(rel), rel).not.toMatch(/Math\.floor\([^)]*\/ 60\)/);
      expect(read(rel), rel).toContain("formatCountdown(");
    }
    const dash = read("src/app/(dashboard)/dashboard/reservations/page.tsx");
    expect(dash).toContain("hold expired");
    expect(dash).toContain("holdRemainingSeconds(w.holdExpiresAt");
    const track = read("src/features/orders/track-form.tsx");
    expect(track).toContain("The hold on your table ran out");
    expect(track).toContain("The deposit hold on your table has run out");
  });
});
