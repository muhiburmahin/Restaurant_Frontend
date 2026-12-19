import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 49 (2026-12-19 07:00): empty-state copy sweep. Filtered
 * empty states interpolated the filter label unconditionally, so an
 * empty "All" view read "No all reservations" / "No All events
 * scheduled" / "No photos in All yet", and the dashboard
 * reservations/orders/enquiries + content gallery states offered no
 * way back to the full list (customers/menu/events already did).
 * Fix: "All" gets its own honest title/line, a non-"All" filter gets
 * a Show-all action, and no useless Show-all renders on "All".
 */
describe("empty-state copy (batch 49)", () => {
  const cases: Array<[string, string, string]> = [
    ["src/app/(dashboard)/dashboard/reservations/page.tsx", "No reservations yet", "Show all reservations"],
    ["src/app/(dashboard)/dashboard/orders/page.tsx", "No orders yet", "Show all orders"],
    ["src/app/(dashboard)/dashboard/enquiries/page.tsx", "No enquiries yet", "Show all enquiries"],
    ["src/app/(dashboard)/dashboard/content/page.tsx", "No photos yet", "Show all photos"],
    ["src/features/events/events-board.tsx", "No events scheduled yet", "Show all events"],
    ["src/features/gallery/gallery-grid.tsx", "No photos yet", "Show all photos"],
  ];

  it.each(cases)("%s guards the All filter and offers Show all", (file, allTitle, showAll) => {
    const src = read(file);
    expect(src).toContain(`"${allTitle}"`);
    expect(src).toContain(showAll);
    expect(src).toMatch(/!== "All"/);
  });

  it("no empty-state title interpolates a filter label without an All guard nearby", () => {
    for (const [file] of cases) {
      const src = read(file);
      for (const match of src.matchAll(/title=\{`No \$\{/g)) {
        const before = src.slice(Math.max(0, (match.index ?? 0) - 120), match.index);
        expect(before, file).toContain('=== "All" ?');
      }
    }
  });
});
