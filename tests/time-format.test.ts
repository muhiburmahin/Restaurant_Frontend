import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  formatDate, formatInstantTimeLabel, formatWallTimeLabel, instantDateISO,
} from "@/lib/format";
import { mapEvents } from "@/lib/api/mappers";

const read = (p: string) => readFileSync(p, "utf8");

describe("time format (batch 59)", () => {
  it("wall times are strict: invalid values never render a bogus label", () => {
    expect(formatWallTimeLabel("19:30")).toBe("7:30 PM");
    expect(formatWallTimeLabel("00:15")).toBe("12:15 AM");
    expect(formatWallTimeLabel("12:00")).toBe("12:00 PM");
    expect(formatWallTimeLabel("19:30:00")).toBe("7:30 PM");
    expect(formatWallTimeLabel("25:99")).toBe("25:99");
    expect(formatWallTimeLabel("7:30 PM")).toBe("7:30 PM");
  });

  it("instants render in the restaurant zone, invalid ones are omitted", () => {
    // 2026-12-19T00:40Z is 7:40 PM on Dec 18 in New York (EST).
    expect(formatInstantTimeLabel("2026-12-19T00:40:00.000Z")).toBe("7:40 PM");
    expect(instantDateISO("2026-12-19T00:40:00.000Z")).toBe("2026-12-18");
    expect(formatInstantTimeLabel("not-a-time")).toBeNull();
    expect(formatInstantTimeLabel(null)).toBeNull();
    expect(instantDateISO(undefined)).toBeNull();
  });

  it("formatDate puts a full instant on the restaurant calendar day", () => {
    expect(formatDate("2026-12-19")).toContain("Dec 19, 2026");
    expect(formatDate("2026-12-19T01:00:00.000Z")).toContain("Dec 18, 2026");
    expect(formatDate("not-a-date")).toBe("not-a-date");
  });

  it("late-evening events keep date and time on the same restaurant day", () => {
    const [event] = mapEvents({
      items: [{
        id: "e1", title: "Late tasting", startsAt: "2026-12-19T01:00:00.000Z",
        roomLabel: "Oak Room", isFree: true, tiers: [],
      }],
    });
    expect(event?.date).toBe("2026-12-18");
    expect(event?.time).toBe("8:00 PM");
  });

  it("guest tracker and shared helpers use the restaurant zone", () => {
    const track = read("src/features/orders/track-form.tsx");
    expect(track).toContain("formatInstantTimeLabel(order.promisedAt)");
    expect(track).not.toContain("toLocaleTimeString");
    expect(read("src/features/dashboard/admin-api.ts"))
      .toContain("return formatWallTimeLabel(time)");
    expect(read("src/features/account/account-api.ts"))
      .toContain("return formatWallTimeLabel(time24)");
  });
});
