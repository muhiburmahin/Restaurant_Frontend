import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countLabel } from "@/lib/format";

const read = (p: string) => readFileSync(p, "utf8");

describe("count-noun copy (batch 57)", () => {
  it("singularises reachable counts of 1", () => {
    expect(countLabel(1, "guest")).toBe("1 guest");
    expect(countLabel(1, "seat")).toBe("1 seat");
    expect(countLabel(1, "point")).toBe("1 point");
    expect(countLabel(1, "person", "people")).toBe("1 person");
    expect(countLabel(25, "person", "people")).toBe("25 people");
    expect(countLabel(1, "table")).toBe("1 table");
    expect(countLabel(1, "cover")).toBe("1 cover");
    expect(countLabel(1234, "point")).toBe("1,234 points");
  });

  it("no reachable surface interpolates a raw count + fixed plural", () => {
    const wizard = read("src/features/reservations/reservation-wizard.tsx");
    expect(wizard).not.toMatch(/\{guests\} guests/);
    const events = read("src/features/events/events-board.tsx");
    expect(events).not.toMatch(/seatsLeft\} seats/);
    expect(events).toContain('countLabel(event.seatsLeft, "seat")');
    const corporate = read("src/features/gift-cards/corporate.tsx");
    expect(corporate).toContain('countLabel(Number(guests), "person", "people")');
    const account = read("src/app/(account)/account/page.tsx");
    expect(account).not.toMatch(/\{points\} points/);
    expect(account).not.toMatch(/redeemPoints\} points/);
    const gallery = read("src/app/(public)/gallery/page.tsx");
    expect(gallery).toContain('shownTotal === 1 ? "photo" : "photos"');
  });
});
