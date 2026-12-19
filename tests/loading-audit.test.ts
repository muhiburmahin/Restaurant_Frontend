import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 31 (2026-12-18 22:00): slow-network / loading-state audit,
 * prod build + headless Chromium with CDP network throttling
 * (2.5s latency, 20KB/s) and a temporary skeleton harness route
 * (deleted before the zip). Evidence: qa-batch31-loading/.
 *
 * Finding: client-side navigation to a static route keeps the old page
 * on screen until the RSC payload arrives — loading.tsx skeletons do
 * not show — so slow clicks gave no feedback at all. Fix: LinkPending
 * (useLinkStatus) inside the main navigation links. Skeleton visuals
 * themselves passed 390/1440 light+dark, aria-busy/status announced,
 * reduced-motion stops the shimmer, zero overflow/console errors.
 * 160 CSS px (400% zoom, beyond the WCAG 320 reflow requirement that
 * batch 29 verified) still overflows: minimum usable layout width is
 * ~245-255px; a global overflow-wrap/min-width override was rejected
 * as a design risk for a beyond-spec width.
 */
describe("slow-network navigation feedback guards", () => {
  it("LinkPending waits 150ms, then announces with a spinner", () => {
    const src = read("src/components/shared/link-pending.tsx");
    expect(src).toContain("useLinkStatus");
    expect(src).toContain("setTimeout(() => setShow(true), 150)");
    expect(src).toContain('role="status"');
    expect(src).toContain("animate-spin");
    expect(src).toContain("Loading…");
  });

  it("main navigation surfaces render LinkPending inside their links", () => {
    for (const rel of [
      "src/components/shared/navbar.tsx",
      "src/components/shared/footer.tsx",
      "src/components/shared/sidebar.tsx",
      "src/components/shared/sticky-bar.tsx",
      "src/components/ui/button.tsx",
    ]) {
      expect(read(rel), rel).toContain("<LinkPending");
    }
  });

  it("dashboard slot skeletons announce like every other boundary", () => {
    for (const rel of [
      "src/app/(dashboard)/@analytics/loading.tsx",
      "src/app/(dashboard)/@notifications/loading.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).toContain('role="status"');
      expect(src, rel).toContain('aria-busy="true"');
    }
  });

  it("skeleton shimmer stops under reduced motion and has a dark variant", () => {
    const css = read("src/app/global.css");
    expect(css).toContain(".skeleton { animation: none; }");
    expect(css).toContain('html[data-theme="dark"] .skeleton');
  });
});
