import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BackToTop, ScrollReveal } from "@/components/shared/motion";

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("Phase 7 motion & reduced-motion accessibility guards", () => {
  it("global.css defines GPU-only motion classes and disables them under prefers-reduced-motion", () => {
    const css = read("src/app/global.css");
    expect(css).toContain("@keyframes eo-fade-up");
    expect(css).toContain("@keyframes eo-hero-zoom");
    expect(css).toContain("@keyframes eo-page-enter");
    expect(css).toContain(".eo-card");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain('.eo-reveal[data-reveal="hidden"] { opacity: 1; transform: none; }');
  });

  it("ScrollReveal renders children visibly in SSR (progressive enhancement)", () => {
    const html = renderToStaticMarkup(
      createElement(ScrollReveal, { delayMs: 120, children: createElement("p", null, "Signature dish") }),
    );
    expect(html).toContain("Signature dish");
    expect(html).toContain("eo-reveal");
    expect(html).not.toContain('data-reveal="hidden"');
  });

  it("BackToTop has an accessible label and >=44px touch target", () => {
    const html = renderToStaticMarkup(createElement(BackToTop));
    expect(html).toContain('aria-label="Back to top"');
    expect(html).toContain("size-11");
  });

  it("PublicShell mounts eo-page-enter and BackToTop", () => {
    const shell = read("src/components/layouts/public-shell.tsx");
    expect(shell).toContain("eo-page-enter");
    expect(shell).toContain("BackToTop");
  });
});
