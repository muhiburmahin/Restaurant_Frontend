import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatDate, isRealISODate, todayISO, todayInTimeZone, zonedWallTimeToDate,
} from "@/lib/format";
import { recipientSchema } from "@/features/gift-cards/schemas";
import { parseContentSlots } from "@/features/content/content-slots-core";
import { legalContentSchema, pressItemSchema } from "@/features/content/content-slots";

/**
 * QA batch 40 (2026-12-19 02:30): date/time input locale + min/max sweep.
 * All 12 native date/time inputs audited (reservations, quick-reserve,
 * gift schedule, catering, private dining, reports range, special dates,
 * promo expiry, press/legal dates). Already correct: reservation +
 * quick-reserve min/max = today..today+bookingWindowDays with Monday
 * validation, catering/private-dining/promo min=today with matching schema
 * refines, press/legal max=today. Defects pinned here:
 * 1. Gift schedule promised "restaurant local time" but converted in the
 *    guest's browser zone (schema future-check + scheduledAt + min date).
 * 2. Press/legal "not in the future" used the UTC date while the inputs'
 *    max used local today — a day apart near midnight either side of UTC.
 * 3. Date.parse rollover accepted impossible dates (2026-02-30 -> 2 Mar)
 *    in content slots, reservation/waitlist prefill and legal mappers.
 * 4. Reports custom range: cleared start gave NaN days + no error, cleared
 *    end gave the wrong message, and neither input carried min/max.
 * 5. Special-hours dates could be added in the past; track promised-by
 *    used the browser locale while every other label pins en-US.
 */
const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("isRealISODate", () => {
  it("accepts real dates incl. leap day, rejects rollover/impossible ones", () => {
    expect(isRealISODate("2026-12-19")).toBe(true);
    expect(isRealISODate("2028-02-29")).toBe(true);
    expect(isRealISODate("2026-02-29")).toBe(false);
    expect(isRealISODate("2026-02-30")).toBe(false);
    expect(isRealISODate("2026-13-01")).toBe(false);
    expect(isRealISODate("2026-00-10")).toBe(false);
    expect(isRealISODate("19/12/2026")).toBe(false);
    expect(isRealISODate("")).toBe(false);
  });
  it("formatDate never renders Invalid Date", () => {
    expect(formatDate("2026-12-19")).toContain("Dec 19, 2026");
    expect(formatDate("not-a-date")).toBe("not-a-date");
  });
});

describe("restaurant-local gift scheduling", () => {
  it("converts wall time in America/New_York across DST", () => {
    // Winter (EST, UTC-5) and summer (EDT, UTC-4).
    expect(zonedWallTimeToDate("2026-12-25", "09:00").toISOString())
      .toBe("2026-12-25T14:00:00.000Z");
    expect(zonedWallTimeToDate("2026-07-04", "09:00").toISOString())
      .toBe("2026-07-04T13:00:00.000Z");
    expect(zonedWallTimeToDate("2026-02-30", "09:00").getTime()).toBeNaN();
    expect(zonedWallTimeToDate("2026-12-25", "25:00").getTime()).toBeNaN();
  });
  it("todayInTimeZone follows the restaurant calendar, not UTC/browser", () => {
    // 2026-12-19 02:30 Dhaka = 2026-12-18 15:30 New York.
    expect(todayInTimeZone("America/New_York", new Date("2026-12-18T20:30:00Z")))
      .toBe("2026-12-18");
    expect(todayInTimeZone("Asia/Dhaka", new Date("2026-12-18T20:30:00Z")))
      .toBe("2026-12-19");
  });
  it("schema rejects impossible send dates and past restaurant-local times", () => {
    const base = {
      recipientName: "Maya Rahman", recipientEmail: "maya@example.com",
      recipientEmailConfirm: "maya@example.com", senderName: "Alex Chen",
      message: "",
    };
    const bad = recipientSchema("schedule").safeParse({
      ...base, deliveryDate: "2999-02-30", deliveryTime: "09:00",
    });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.error.issues[0]?.message).toBe("Enter a real send date (YYYY-MM-DD).");
    }
    const past = recipientSchema("schedule").safeParse({
      ...base, deliveryDate: "2020-01-01", deliveryTime: "09:00",
    });
    expect(past.success).toBe(false);
    const future = recipientSchema("schedule").safeParse({
      ...base, deliveryDate: "2999-01-01", deliveryTime: "09:00",
    });
    expect(future.success).toBe(true);
  });
  it("wizard wires min + scheduledAt through the restaurant zone", () => {
    const wizard = read("src/features/gift-cards/gift-card-wizard.tsx");
    expect(wizard).toContain("min={todayInTimeZone()}");
    expect(wizard).toContain("zonedWallTimeToDate(deliveryDate, deliveryTime).toISOString()");
    expect(wizard).not.toContain("new Date(`${deliveryDate}T${deliveryTime}:00`)");
  });
});

describe("press/legal future check uses local today (matches input max)", () => {
  it("today's local date is accepted, tomorrow rejected, Feb 30 rejected", () => {
    const item = {
      id: 1, outlet: "Example Gazette", headline: "A hearth worth travelling for",
      quote: "", url: "", published: true,
    };
    expect(pressItemSchema.safeParse({ ...item, date: todayISO() }).success).toBe(true);
    expect(pressItemSchema.safeParse({ ...item, date: todayISO(1) }).success).toBe(false);
    expect(pressItemSchema.safeParse({ ...item, date: "2026-02-30" }).success).toBe(false);
    expect(legalContentSchema.safeParse({ body: "Text.", lastUpdated: todayISO() }).success)
      .toBe(true);
    expect(legalContentSchema.safeParse({ body: "Text.", lastUpdated: todayISO(1) }).success)
      .toBe(false);
  });
  it("stored slots with impossible dates fall back instead of rolling over", () => {
    const raw = JSON.stringify({
      privacy: { body: "Text.", lastUpdated: "2026-02-30" },
    });
    expect(parseContentSlots(raw).privacy).toEqual({ body: "", lastUpdated: "" });
  });
  it("no UTC-date comparison remains in content slots", () => {
    for (const rel of [
      "src/features/content/content-slots.ts",
      "src/features/content/content-slots-core.ts",
    ]) {
      expect(read(rel)).not.toContain("toISOString().slice(0, 10)");
    }
  });
});

describe("reports / special dates / prefill wiring", () => {
  it("reports range guards empty dates, NaN days and min/max", () => {
    const page = read("src/app/(dashboard)/dashboard/reports/page.tsx");
    expect(page).toContain("Choose a start date for the custom range.");
    expect(page).toContain("Choose an end date for the custom range.");
    expect(page).toContain("Number.isFinite(rawCustomDays)");
    expect(page).toContain('type="date" max={today}');
    expect(page).toContain('type="date" min={start || undefined}');
  });
  it("special-hours dates cannot be added in the past", () => {
    const page = read("src/app/(dashboard)/dashboard/content/page.tsx");
    expect(page).toContain('id="special-date" type="date" min={todayISO()}');
    expect(page).toContain("special hours only apply to upcoming dates");
  });
  it("reservation/waitlist prefill and legal mapper reject impossible dates", () => {
    for (const rel of [
      "src/app/(public)/reservations/page.tsx",
      "src/app/(public)/waitlist/page.tsx",
      "src/features/public-content/mappers.ts",
    ]) {
      expect(read(rel)).toContain("isRealISODate");
    }
  });
  it("track promised-by uses the shared restaurant-zone label (batch 59)", () => {
    expect(read("src/features/orders/track-form.tsx"))
      .toContain("formatInstantTimeLabel(order.promisedAt)");
    expect(read("src/features/orders/track-form.tsx"))
      .not.toContain("toLocaleTimeString");
  });
});
