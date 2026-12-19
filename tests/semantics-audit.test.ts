import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const tsxFiles = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxFiles(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []);

/**
 * QA batch 28 (2026-12-18 20:00): screen-reader semantics audit on
 * dashboard/account/auth + key public flows, reduced-motion and
 * forced-colors emulation. Defects found in the browser and fixed;
 * these guards keep them from regressing. Evidence:
 * qa-batch28-semantics/ (metrics, interactions, screenshots).
 */
describe("semantics audit guards", () => {
  it("forced-colors mode keeps a visible focus outline", () => {
    const css = read("src/app/global.css");
    // box-shadow focus ring is stripped by forced-colors; outline is not.
    expect(css).toMatch(/@media \(forced-colors: active\) \{[^}]*:focus-visible \{[^}]*outline: 2px solid Highlight/);
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("modal dialog announces aria-modal (Radix does not render it)", () => {
    expect(read("src/components/ui/modal.tsx")).toContain('aria-modal="true"');
  });

  it("every table header cell carries a scope", () => {
    for (const file of tsxFiles("src")) {
      for (const tag of read(file).match(/<th\b[^>]*>/g) ?? []) {
        expect(tag, `${file}: ${tag}`).toContain("scope=");
      }
    }
  });

  it("filter/tab-like controls use pressed buttons, not fake tabs", () => {
    // role=tab without tabpanel/aria-controls misleads screen readers;
    // these are toggle groups.
    for (const file of tsxFiles("src")) {
      const src = read(file);
      expect(src, file).not.toContain('role="tab"');
      expect(src, file).not.toContain('role="tablist"');
    }
    expect(read("src/features/admin/shared.tsx")).toContain("aria-pressed={value === t.id}");
    expect(read("src/features/orders/track-form.tsx")).toContain("aria-pressed={tab === t.id}");
  });

  it("in-page section buttons do not claim aria-current=page", () => {
    expect(read("src/app/(account)/account/page.tsx")).toContain("aria-pressed={tab === t.id}");
    expect(read("src/app/(dashboard)/dashboard/settings/page.tsx")).toContain("aria-pressed={active === s.id}");
  });

  it("repeated switches and hour fields carry context in their name", () => {
    expect(read("src/features/admin/shared.tsx")).toContain("ariaLabel ?? label");
    expect(read("src/app/(dashboard)/dashboard/menu-management/page.tsx")).toContain("ariaLabel={`${d.name} on the public menu`}");
    const settings = read("src/app/(dashboard)/dashboard/settings/page.tsx");
    expect(settings).toContain("ariaLabel={`Closed on ${day}`}");
    expect(settings).toContain("aria-label={`${day} opens`}");
    expect(settings).toContain("aria-label={`${day} closes`}");
  });

  it("heading order: empty order and event cards sit at h2 under the page h1", () => {
    expect(read("src/features/checkout/checkout-form.tsx")).toContain("<EmptyState headingLevel={2}");
    expect(read("src/features/events/events-board.tsx")).toContain(
      '<h2 className="font-display text-2xl font-semibold">{event.title}</h2>');
  });

  it("dashboard sidebar landmark and table status are labelled/live", () => {
    expect(read("src/components/shared/sidebar.tsx")).toContain('<aside aria-label="Dashboard sidebar"');
    expect(read("src/features/dashboard/data-table.tsx")).toContain('<p className="text-ink-muted" role="status">');
  });

  it("toasts and field errors announce via live regions / alert role", () => {
    // Batch 35: toast announcements moved from a role inserted with the
    // toast to persistent sr-only polite/assertive live regions (see
    // tests/semantics-live-regions.test.ts).
    const toast = read("src/components/ui/toast.tsx");
    expect(toast).toContain('aria-live="polite"');
    expect(toast).toContain('aria-live="assertive"');
    expect(read("src/components/ui/field.tsx")).toContain('role="alert"');
  });
});
