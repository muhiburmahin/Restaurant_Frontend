import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 48 (2026-12-19 06:30): forced-colors (Windows High Contrast)
 * beyond the focus outline (batch 28). Forced-colors strips author
 * backgrounds, so selected chips/tabs/slots (aria-pressed), switches
 * and preset radios (aria-checked), progress-bar fills (loyalty,
 * operations checklist) and skeleton blocks were invisible. Fix is
 * scoped to the forced-colors media query in global.css only:
 * Highlight outline on selected states, bordered track + Highlight
 * fill on progress bars, outlined skeletons. Normal visuals unchanged.
 */
describe("forced-colors states (batch 48)", () => {
  const css = read("src/app/global.css");
  const block = css.slice(css.indexOf("@media (forced-colors: active)"));

  it("selected pressed/checked/selected states get a Highlight outline", () => {
    expect(block).toContain('[aria-pressed="true"]');
    expect(block).toContain('[aria-checked="true"]');
    expect(block).toContain('[aria-selected="true"]');
    expect(block).toContain("outline: 2px solid Highlight");
  });

  it("progress bars keep a visible track and fill", () => {
    expect(block).toContain('[role="progressbar"]');
    expect(block).toContain("border: 1px solid CanvasText");
    expect(block).toContain('[role="progressbar"] > div');
    expect(block).toContain("background: Highlight");
  });

  it("skeletons stay perceptible", () => {
    expect(block).toContain(".skeleton");
  });

  it("focus outline from batch 28 is still present", () => {
    expect(block).toContain(":focus-visible");
  });
});
