import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addDaysISO, isVenueOpen, parseClockLabel, restaurantTodayISO, zonedClock,
} from "@/lib/format";
import { buildIcs, generateSlots, reservationDateTime } from "@/features/reservations/booking";

const src = (p: string) => readFileSync(p, "utf8");

describe("restaurant-local clock (batch 51)", () => {
  it("weekday/minutes follow America/New_York, not the host zone", () => {
    // Fri 2026-12-18 20:30 UTC = Fri 15:30 EST (Dhaka already Saturday).
    const fri = zonedClock(new Date("2026-12-18T20:30:00Z"));
    expect(fri).toEqual({ dateISO: "2026-12-18", weekdayIndex: 4, minutes: 15 * 60 + 30 });
    // Mon 2026-12-21 04:00 UTC = Sun 23:00 EST, still Sunday at the venue.
    const sun = zonedClock(new Date("2026-12-21T04:00:00Z"));
    expect(sun).toEqual({ dateISO: "2026-12-20", weekdayIndex: 6, minutes: 23 * 60 });
    expect(restaurantTodayISO(0, new Date("2026-12-21T04:00:00Z"))).toBe("2026-12-20");
    expect(restaurantTodayISO(60, new Date("2026-12-21T04:00:00Z"))).toBe("2027-02-18");
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("venue open state incl. midnight close and Monday", () => {
    expect(parseClockLabel("12:00 AM")).toBe(0);
    expect(parseClockLabel("5:00 PM")).toBe(17 * 60);
    expect(parseClockLabel("whenever")).toBeNull();
    expect(isVenueOpen("Closed", 18 * 60)).toBe(false);
    expect(isVenueOpen("5:00 PM – 11:00 PM", 16 * 60)).toBe(false);
    expect(isVenueOpen("5:00 PM – 11:00 PM", 18 * 60)).toBe(true);
    expect(isVenueOpen("5:00 PM – 12:00 AM", 23 * 60 + 30)).toBe(true);
    expect(isVenueOpen("11:00 AM – 12:00 AM", 30)).toBe(false);
    expect(isVenueOpen("garbage", 18 * 60)).toBeNull();
  });

  it("slot past-marking and reservation instant are restaurant-local", () => {
    expect(reservationDateTime("2027-01-15", "19:30").toISOString())
      .toBe("2027-01-16T00:30:00.000Z");
    // A date already past at the restaurant: every slot past, none bookable.
    const past = generateSlots("2020-01-07", "Dining Room");
    expect(past.every((s) => s.status === "past" && s.seatsLeft === 0)).toBe(true);
    const ics = buildIcs({
      code: "EO-1", dateISO: "2027-07-15", slotValue: "19:30",
      area: "Dining Room", guests: 2, guestName: "Alex Park",
    });
    expect(ics).toContain("DTSTART:20270715T233000Z"); // EDT (UTC-4)
    expect(ics).toContain("DTEND:20270716T013000Z");
  });

  it("guest-facing today/open surfaces use the restaurant clock", () => {
    const home = src("src/app/(public)/page.tsx");
    expect(home).toContain("zonedClock()");
    expect(home).not.toContain("getDay()");
    // Static prerender must not freeze "Open now" at build time.
    const hero = src("src/features/home/hero-status.tsx");
    expect(hero).toContain("setInterval(update, 60_000)");
    expect(home).toContain("<HeroStatus");
    const visit = src("src/features/visit/visit.tsx");
    expect(visit).toContain("zonedClock(now)");
    expect(visit).not.toContain("getDay()");
    expect(visit).not.toContain("getHours()");
    for (const f of [
      "src/features/home/quick-reserve-panel.tsx",
      "src/features/reservations/reservation-wizard.tsx",
      "src/features/reservations/schemas.ts",
      "src/features/private-dining/private-dining.tsx",
      "src/features/catering/catering.tsx",
    ]) {
      expect(src(f), f).toContain("restaurantTodayISO");
      expect(src(f), f).not.toMatch(/\btodayISO\(/);
    }
  });
});
