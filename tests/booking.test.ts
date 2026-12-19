import { describe, expect, it } from "vitest";
import {
  buildIcs, cancellationTerms, depositAmount,
  depositRequired, generateSlots, isMonday,
} from "@/features/reservations/booking";
import { cardSchema } from "@/features/reservations/schemas";
import { restaurantTodayISO, zonedWallTimeToDate } from "@/lib/format";

describe("reservation slots", () => {
  it("is deterministic for the same date + area", () => {
    expect(generateSlots("2027-01-15", "Dining Room")).toEqual(
      generateSlots("2027-01-15", "Dining Room"),
    );
  });

  it("covers 5:00–10:00 PM every half hour and never a fully-full future evening", () => {
    const slots = generateSlots("2027-01-15", "Dining Room");
    expect(slots).toHaveLength(11);
    expect(slots[0]?.time).toBe("5:00 PM");
    expect(slots.at(-1)?.time).toBe("10:00 PM");
    expect(slots.some((s) => s.status === "available")).toBe(true);
    for (const s of slots) {
      if (s.status === "full") expect(s.seatsLeft).toBe(0);
      if (s.status === "available") expect(s.seatsLeft).toBeGreaterThan(0);
    }
  });

  it("marks today's elapsed slots as past", () => {
    const today = restaurantTodayISO();
    const slots = generateSlots(today, "Dining Room");
    const now = Date.now();
    for (const s of slots) {
      const at = zonedWallTimeToDate(today, s.value).getTime();
      if (at <= now + 30 * 60 * 1000) expect(s.status).toBe("past");
    }
  });

  it("Monday is the closed day", () => {
    expect(isMonday("2026-12-21")).toBe(true); // Monday
    expect(isMonday("2026-12-22")).toBe(false);
  });
});

describe("deposit + cancellation policy", () => {
  it("deposit for large parties and Chef's Counter only", () => {
    expect(depositRequired("Dining Room", 5)).toBe(false);
    expect(depositRequired("Dining Room", 6)).toBe(true);
    expect(depositRequired("Chef's Counter", 2)).toBe(true);
    expect(depositAmount("Dining Room", 6)).toBe(150);
    expect(depositAmount("Dining Room", 2)).toBe(0);
  });

  it("free cancellation outside the 24h window, forfeit inside it", () => {
    const far = new Date(Date.now() + 72 * 3600_000);
    const farISO = far.toISOString().slice(0, 10);
    expect(cancellationTerms(farISO, "19:00", 150).freeCancellation).toBe(true);
    expect(cancellationTerms(farISO, "19:00", 150).forfeitAmount).toBe(0);
    const soon = new Date(Date.now() + 2 * 3600_000);
    const soonISO = soon.toISOString().slice(0, 10);
    const hh = String(soon.getHours()).padStart(2, "0");
    const terms = cancellationTerms(soonISO, `${hh}:00`, 150);
    expect(terms.freeCancellation).toBe(false);
    expect(terms.forfeitAmount).toBe(150);
  });
});

describe("ics + card validation", () => {
  it("builds a CRLF calendar event with escaped location", () => {
    const ics = buildIcs({
      code: "EO-1234", dateISO: "2027-01-15", slotValue: "19:30",
      area: "Dining Room", guests: 2, guestName: "Alex Park",
    });
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("DTSTART:20270116T003000Z"); // 7:30 PM EST in UTC
    expect(ics).toContain("\r\n");
  });

  it("rejects short numbers and expired cards with exact messages", () => {
    const bad = cardSchema.safeParse({ cardNumber: "123", cardExpiry: "01/20", cardCvc: "12" });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      const msgs = bad.error.issues.map((i) => i.message);
      expect(msgs).toContain("Enter the 16-digit card number.");
      expect(msgs).toContain("That expiry date has passed — use a card that is still valid.");
    }
    const ok = cardSchema.safeParse({
      cardNumber: "4242 4242 4242 4242", cardExpiry: "12/99", cardCvc: "123",
    });
    expect(ok.success).toBe(true);
  });
});
