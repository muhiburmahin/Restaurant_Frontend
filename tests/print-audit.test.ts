import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 30 (2026-12-18 21:00): print stylesheet audit, prod build +
 * headless Chromium print emulation + printToPDF (backgrounds off, the
 * browser default) on menu/reservations/order/gift-cards/reports/home.
 * There was no print CSS at all: sticky navbar, dark footer, dashboard
 * sidebar and buttons all printed, charcoal bands wasted ink, and
 * cream on-dark text would be invisible on white paper. Evidence:
 * qa-batch30-print/ (before/after metrics, PNGs, PDFs).
 */
describe("print stylesheet guards", () => {
  const css = read("src/app/global.css");
  const print = css.slice(css.indexOf("@media print"));

  it("forces light tokens in print, beating the theme provider's inline vars", () => {
    expect(print).toContain("--color-background: #ffffff !important");
    expect(print).toContain("--color-secondary: #ffffff !important");
    expect(print).toContain("--color-on-dark: #14100b !important");
    expect(print).toContain("--color-ink: #14100b !important");
  });

  it("hides chrome and overlays but keeps content asides", () => {
    expect(print).toContain("header, footer,");
    expect(print).toContain('aside[aria-label="Dashboard sidebar"]');
    expect(print).toContain('[role="dialog"]');
    expect(print).toContain('[class~="fixed"]');
    // Order-summary / waitlist asides are content: no blanket aside rule.
    expect(print).not.toMatch(/(^|\n)\s*aside\s*[,{]/);
  });

  it("hides interactive controls and unclips scrollers", () => {
    expect(print).toContain('button, input[type="search"]');
    expect(print).toContain('[class*="overflow-x-auto"]');
    expect(print).toContain("thead { display: table-header-group; }");
    expect(print).toContain("article, figure, tr { break-inside: avoid; }");
  });

  it("keeps the printable gift card dark and colour-exact", () => {
    expect(print).toContain("figure .on-dark");
    expect(print).toContain("print-color-adjust: exact");
  });
});
