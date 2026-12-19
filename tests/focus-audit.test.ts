import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 27 (2026-12-18 19:30): keyboard-focus audit on
 * dashboard/account/auth. Two defects found in the browser and fixed;
 * these guards keep them from regressing. Browser evidence:
 * qa-batch27-focus/ (tab walks, modal focus-return).
 */
describe("keyboard focus audit guards", () => {
  it("dashboard sidebar logo cannot be squeezed to 0px", () => {
    const sidebar = read("src/components/shared/sidebar.tsx");
    // Header wraps (logo + theme toggle + sample badge exceed the
    // 260px lg sidebar on one row) and the logo link never shrinks.
    expect(sidebar).toContain("flex flex-wrap items-center justify-between");
    expect(sidebar).toMatch(/aria-label="Ember & Oak dashboard" className="shrink-0"/);
  });

  it("account modify/cancel modals do not switch tab on open", () => {
    const account = read("src/app/(account)/account/page.tsx");
    for (const fn of ["openModify", "openCancel"]) {
      const start = account.indexOf(`async function ${fn}`);
      expect(start, fn).toBeGreaterThan(-1);
      const body = account.slice(start, account.indexOf("\n  }", start));
      // Switching tab unmounts the overview opener, so modal
      // focus-return dropped to <body>.
      expect(body, fn).not.toContain("setTab(");
    }
  });

  it("modal focus restore falls back to #main when opener unmounted", () => {
    const modal = read("src/components/ui/modal.tsx");
    expect(modal).toContain("opener.isConnected");
    expect(modal).toContain('document.getElementById("main")?.focus()');
  });

  it("visible focus ring is defined globally, incl. dark/on-dark", () => {
    const css = read("src/app/global.css");
    expect(css).toMatch(/:focus-visible \{[^}]*box-shadow:/);
    expect(css).toContain('.on-dark :focus-visible');
    expect(css).toContain('html[data-theme="dark"] :focus-visible');
  });

  it("skip link targets #main in public and dashboard shells", () => {
    for (const rel of [
      "src/components/layouts/public-shell.tsx",
      "src/components/shared/sidebar.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).toContain('href="#main"');
      expect(src, rel).toContain('id="main"');
    }
  });

  it("no positive tabindex anywhere in src", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
      );
    const offenders = walk(path.join(root, "src"))
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => /tabIndex=\{[1-9]|tabindex="[1-9]/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
