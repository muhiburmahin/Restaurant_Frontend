import { describe, expect, it } from "vitest";
import { formatDateRange } from "@/lib/format";

// Batch 60: report ranges rendered raw ISO in the dashboard, CSV and PDF.
describe("formatDateRange", () => {
  it("same year drops the repeated year", () => {
    expect(formatDateRange("2026-12-01", "2026-12-19")).toBe("Dec 1 \u2013 Dec 19, 2026");
  });
  it("cross-year keeps both years", () => {
    expect(formatDateRange("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 \u2013 Jan 2, 2027");
  });
  it("single day collapses to one date", () => {
    expect(formatDateRange("2026-12-19", "2026-12-19")).toBe("Sat, Dec 19, 2026");
  });
  it("supports the PDF-safe separator", () => {
    expect(formatDateRange("2026-11-19", "2026-12-18", " to ")).toBe("Nov 19 to Dec 18, 2026");
  });
  it("invalid input passes through unchanged", () => {
    expect(formatDateRange("2026-02-30", "2026-03-01")).toBe("2026-02-30 \u2013 2026-03-01");
  });
});
