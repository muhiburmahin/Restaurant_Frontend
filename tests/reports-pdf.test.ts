import { describe, expect, it } from "vitest";
import { buildReportPdf, escapePdfText, sanitizePdfText } from "@/features/reports/pdf";
import { computeReportData, reportRangeDays } from "@/features/reports/report-data";
import { moneyExact } from "@/lib/format";

/** Decode bytes 1:1 so uncompressed content streams are searchable. */
const asText = (pdf: Uint8Array) => Buffer.from(pdf).toString("latin1");

function pageCount(text: string): number {
  const count = /\/Type \/Pages[\s\S]*?\/Count (\d+)/.exec(text);
  expect(count, "Pages /Count present").not.toBeNull();
  return Number(count![1]);
}

const baseInput = {
  start: "2026-11-19",
  end: "2026-12-18",
  days: 30,
  generatedAt: "2026-12-18T08:00:00.000Z",
  isSample: true,
  data: computeReportData(30),
};

describe("report PDF generation", () => {
  it("produces a real PDF with magic bytes, EOF and a valid xref offset", () => {
    const pdf = buildReportPdf(baseInput);
    const text = asText(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdf.length).toBeGreaterThan(2_000);

    const startxref = /startxref\n(\d+)\n%%EOF/.exec(text);
    expect(startxref).not.toBeNull();
    expect(text.slice(Number(startxref![1]), Number(startxref![1]) + 4)).toBe("xref");
  });

  it("has at least one page and page objects match /Count", () => {
    const text = asText(buildReportPdf(baseInput));
    const count = pageCount(text);
    expect(count).toBeGreaterThanOrEqual(1);
    expect(text.match(/\/Type \/Page(?!s)/g)?.length).toBe(count);
    expect(text).toContain(`Page 1 of ${count}`);
  });

  it("labels sample data and carries the range and dashboard figures", () => {
    const text = asText(buildReportPdf(baseInput));
    expect(text).toContain("SAMPLE DATA");
    expect(text).toContain("not real trading results");
    // Parentheses are escaped inside PDF literal strings.
    expect(text).toContain("Nov 19 to Dec 18, 2026 \\(30 days\\)");
    expect(text).toContain(moneyExact(baseInput.data.saved));
    expect(text).toContain(moneyExact(baseInput.data.revenue));
    expect(text).toContain("Revenue by channel");
    expect(text).toContain("Top dishes");
    // Metadata title is labelled too (escaped in the Info dictionary).
    expect(text).toContain("\\(sample data\\)");
  });

  it("omits the sample banner only when isSample is false", () => {
    const text = asText(buildReportPdf({ ...baseInput, isSample: false }));
    expect(text).not.toContain("SAMPLE DATA");
  });

  it("escapes parentheses and backslashes in rendered text", () => {
    expect(escapePdfText("Chef's (Counter) \\ tasting")).toBe(
      "Chef's \\(Counter\\) \\\\ tasting",
    );
    const data = computeReportData(30);
    data.topDishes = [
      { name: "Chef's (Counter) \\ special", orders: 12, revenue: 552, margin: 66 },
    ];
    const text = asText(buildReportPdf({ ...baseInput, data }));
    expect(text).toContain("Chef's \\(Counter\\) \\\\ special");
    // The unescaped form must not appear as a literal string payload.
    expect(text).not.toContain("(Chef's (Counter)");
  });

  it("transliterates typographic punctuation to WinAnsi-safe text", () => {
    expect(sanitizePdfText("Peak 7–9 PM → covers ÷ orders")).toBe(
      "Peak 7-9 PM to covers / orders",
    );
    expect(sanitizePdfText("crème brûlée")).toBe("crème brûlée");
  });

  it("paginates long reports across multiple pages with footers", () => {
    const data = computeReportData(90);
    data.channels = Array.from({ length: 120 }, (_, i) => ({
      label: `Channel ${i + 1} with a reasonably long descriptive label`,
      value: 100 + i,
    }));
    const text = asText(
      buildReportPdf({ ...baseInput, days: 90, data }),
    );
    const count = pageCount(text);
    expect(count).toBeGreaterThanOrEqual(2);
    expect(text.match(/\/Type \/Page(?!s)/g)?.length).toBe(count);
    expect(text).toContain(`Page ${count} of ${count}`);
    expect(text).toContain("Channel 120");
  });
});

describe("report range helpers", () => {
  it("counts inclusive days and rejects impossible dates", () => {
    expect(reportRangeDays("2026-12-01", "2026-12-01")).toBe(1);
    expect(reportRangeDays("2026-11-19", "2026-12-18")).toBe(30);
    expect(reportRangeDays("2026-02-31", "2026-03-01")).toBeNull();
    expect(reportRangeDays("not-a-date", "2026-03-01")).toBeNull();
  });

  it("keeps the sample maths deterministic", () => {
    expect(computeReportData(30)).toEqual(computeReportData(30));
    expect(computeReportData(1).days).toBe(1);
  });
});
