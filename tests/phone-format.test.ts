import { describe, expect, it } from "vitest";
import { formatPhone } from "@/lib/format";

describe("formatPhone (batch 61)", () => {
  it("formats stored North-American numbers in the design form", () => {
    expect(formatPhone("+15550102211")).toBe("(555) 010-2211");
    expect(formatPhone("5550102211")).toBe("(555) 010-2211");
    expect(formatPhone("1-555-010-2211")).toBe("(555) 010-2211");
    expect(formatPhone("(555) 010-2211")).toBe("(555) 010-2211");
  });
  it("passes through anything it cannot safely reformat", () => {
    expect(formatPhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
    expect(formatPhone("555-010-2211 x9")).toBe("555-010-2211 x9");
    expect(formatPhone("—")).toBe("—");
    expect(formatPhone("")).toBe("");
    expect(formatPhone(null)).toBe("");
    expect(formatPhone(undefined)).toBe("");
  });
});
