import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countLabel } from "@/lib/format";

const read = (p: string) => readFileSync(p, "utf8");

describe("duration copy (batch 56)", () => {
  it("singularises admin-configurable durations at 1", () => {
    // Settings allow cancellationHours 0-720 and bookingWindowDays
    // 1-365, so 1 is reachable and must never read "1 hours/days".
    expect(countLabel(1, "hour")).toBe("1 hour");
    expect(countLabel(24, "hour")).toBe("24 hours");
    expect(countLabel(1, "day")).toBe("1 day");
    expect(countLabel(30, "day")).toBe("30 days");
    expect(countLabel(1, "minute")).toBe("1 minute");
    expect(countLabel(25, "minute")).toBe("25 minutes");
  });

  it("no duration surface interpolates the raw value + fixed plural", () => {
    for (const p of [
      "src/app/(public)/reservations/page.tsx",
      "src/app/(public)/waitlist/page.tsx",
      "src/app/(public)/faq/page.tsx",
      "src/app/(public)/about/page.tsx",
      "src/app/(account)/account/page.tsx",
      "src/app/(dashboard)/dashboard/settings/page.tsx",
      "src/features/reservations/booking.ts",
      "src/features/reservations/reservation-wizard.tsx",
      "src/features/reservations/schemas.ts",
      "src/features/home/quick-reserve-panel.tsx",
    ]) {
      const src = read(p);
      expect(src, p).not.toMatch(
        /(cancellationWindowHours|cancellationHours|bookingWindowDays|walkInWaitMinutes)\}?\s*(hours|days|minutes)\b/,
      );
      expect(src, p).toContain("countLabel(");
    }
  });

  it("settings ranges really do allow the singular value", () => {
    const settings = read("src/app/(dashboard)/dashboard/settings/page.tsx");
    expect(settings).toContain('num("cancellationHours", "the free cancellation window (hours)", 0, 720)');
    expect(settings).toContain('num("bookingWindowDays", "the booking window (days)", 1, 365, true)');
  });
});
