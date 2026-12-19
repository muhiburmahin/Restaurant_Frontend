import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const css = readFileSync(path.join(root, "src/app/global.css"), "utf8");
const block = css.slice(
  css.indexOf("@media (prefers-contrast: more)"),
  css.indexOf("@media (prefers-reduced-motion: reduce)"),
);

/**
 * QA batch 52 (2026-12-19 08:30): prefers-contrast: more was unhandled.
 * Muted text (placeholders/hints/body copy), hairline borders and the
 * focus ring must strengthen when the OS asks for more contrast.
 * Preset tokens are inline on <html>, hence !important token overrides.
 */
describe("prefers-contrast: more (batch 52)", () => {
  it("muted text rises to full ink strength", () => {
    expect(block).toContain("--color-ink-muted: var(--color-ink) !important");
  });
  it("hairline borders strengthen in both modes", () => {
    expect(block).toContain("--color-line:");
    expect(block).toContain("--color-line-dark:");
  });
  it("focus ring thickens on light, dark and on-dark surfaces", () => {
    expect(block).toContain("0 0 0 6px var(--color-gold-text)");
    expect(block).toContain("0 0 0 6px var(--color-primary-on-dark)");
  });
  it("on-dark hints go full strength, auth card keeps light treatment", () => {
    expect(block).toContain(".on-dark .field-hint");
    expect(block).toContain(".on-dark .auth-card .field-hint");
  });
});
