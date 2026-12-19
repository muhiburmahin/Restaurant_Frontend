import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 29 (2026-12-18 20:30): WCAG 1.4.10 reflow (320 CSS px)
 * + 1.4.12 text-spacing audit, prod build + headless Chromium, 10
 * routes x 3 conditions. Zero horizontal overflow / controls out of
 * viewport / text spill everywhere; one defect found + fixed: the
 * fixed mobile StickyBar permanently covered the footer's last line
 * at max scroll (main had pb-16 clearance, the footer after it did
 * not). Evidence: qa-batch29-reflow/ (metrics, occlusion, shots).
 */
describe("reflow / text-spacing audit guards", () => {
  it("footer clears the fixed mobile sticky bar (except /order, sm+)", () => {
    const footer = read("src/components/shared/footer.tsx");
    expect(footer).toContain('pathname.startsWith("/order")');
    expect(footer).toContain('"pb-16 sm:pb-0"');
    expect(footer).toContain("${barClearance}");
  });

  it("sticky bar stays mobile-only with a bounded height the clearance covers", () => {
    const bar = read("src/components/shared/sticky-bar.tsx");
    // fixed bottom bar, hidden from sm up and on checkout; min-h-14
    // (56px) + border fits inside the pb-16 (64px) clearance.
    expect(bar).toContain("fixed inset-x-0 bottom-0");
    expect(bar).toContain("sm:hidden");
    expect(bar).toContain("min-h-14");
    expect(bar).toContain('pathname.startsWith("/order")');
  });

  it("public shell keeps main clearance above the footer", () => {
    expect(read("src/components/layouts/public-shell.tsx")).toContain("pb-16");
  });
});
