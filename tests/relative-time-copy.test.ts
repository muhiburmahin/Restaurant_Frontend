import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatAgeLabel, formatInstantDateTimeLabel } from "../src/lib/format";
import { ageLabel } from "../src/features/dashboard/admin-api";
import { mapStaff } from "../src/features/admin/api";
import { dateTimeLabel } from "../src/features/operations/api";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const NOW = Date.parse("2026-12-19T17:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

/**
 * QA batch 68 (2026-12-19 16:30): relative-time copy sweep.
 * ageLabel clamped future instants to "1m ago" and rendered stale
 * rows as "3,650 days ago"; staff last-login could render
 * "Invalid Date", and operations/track date-time labels used the
 * viewer's zone (or echoed the raw backend string when invalid).
 * Fix: formatAgeLabel/formatInstantDateTimeLabel in lib/format
 * (restaurant zone) at all those sites.
 */
describe("relative-time copy sweep (batch 68)", () => {
  it("age labels keep design forms and scale past days", () => {
    expect(formatAgeLabel(ago(20_000), NOW)).toBe("Just now");
    expect(formatAgeLabel(ago(12 * 60_000), NOW)).toBe("12m ago");
    expect(formatAgeLabel(ago(5 * 3_600_000), NOW)).toBe("5h ago");
    expect(formatAgeLabel(ago(26 * 3_600_000), NOW)).toBe("Yesterday");
    expect(formatAgeLabel(ago(3 * 86_400_000), NOW)).toBe("3 days ago");
    expect(formatAgeLabel(ago(21 * 86_400_000), NOW)).toBe("3 weeks ago");
    expect(formatAgeLabel(ago(90 * 86_400_000), NOW)).toBe("3 months ago");
    expect(formatAgeLabel(ago(800 * 86_400_000), NOW)).toBe("2 years ago");
    expect(ageLabel(ago(5 * 3_600_000), NOW)).toBe("5h ago");
  });

  it("future and invalid instants never claim they already happened", () => {
    expect(formatAgeLabel(ago(-30_000), NOW)).toBe("Just now");
    expect(formatAgeLabel("2027-01-16T12:00:00.000Z", NOW)).not.toContain("ago");
    expect(formatAgeLabel("not-a-date", NOW)).toBe("—");
    expect(formatAgeLabel(null, NOW)).toBe("—");
    expect(formatAgeLabel(ago(60_000), Number.NaN)).toBe("—");
  });

  it("date-time labels use restaurant zone and reject invalid input", () => {
    // 17:00Z is 12:00 PM in New York (EST), not the viewer's zone.
    expect(formatInstantDateTimeLabel("2026-12-19T17:00:00.000Z"))
      .toBe("Dec 19, 12:00 PM");
    expect(formatInstantDateTimeLabel("2026-12-19T17:00:00.000Z", { weekday: true }))
      .toBe("Sat, Dec 19, 12:00 PM");
    expect(formatInstantDateTimeLabel("not-a-date")).toBeNull();
    expect(dateTimeLabel("not-a-date")).toBe("—");
    expect(dateTimeLabel("")).toBe("—");
  });

  it("staff last-login never renders Invalid Date", () => {
    const base = {
      id: "s1", email: "a@example.com", phone: null, firstName: "A",
      lastName: "B", roles: ["HOST"], primaryRole: "HOST", status: "ACTIVE",
      pendingInviteExpiresAt: null,
    };
    expect(mapStaff({ ...base, lastLoginAt: "garbage" }).lastActive).toBe("—");
    expect(mapStaff({ ...base, lastLoginAt: null }).lastActive)
      .toBe("Never signed in");
  });

  it("no hand-rolled relative/date-time maths remains at swept sites", () => {
    expect(read("src/features/dashboard/admin-api.ts")).toContain("formatAgeLabel(iso, now)");
    expect(read("src/features/admin/api.ts")).not.toContain("Invalid Date");
    expect(read("src/features/operations/api.ts")).not.toMatch(/toLocaleString/);
    expect(read("src/features/orders/track-form.tsx")).not.toMatch(/toLocaleString/);
  });
});
