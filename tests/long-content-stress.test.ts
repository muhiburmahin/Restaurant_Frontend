import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 47 (2026-12-19 06:00): long-content stress. Real data brings
 * very long names, unbroken emails/codes and large amounts; body is
 * overflow-x: clip, so anything that cannot wrap is silently cut off.
 * Defects: toast message (flex item, no min-w-0/wrap — long invite email
 * overflowed the max-w-sm toast), Badge (long tag overflowed its card),
 * StatCard value/note (large amount in a narrow grid card), customers
 * desktop email cell (mobile card already wrapped), account header
 * name/meta line, reservations/orders mobile + live-panel guest lines.
 * Fixes are wrap-only: visuals at normal lengths are unchanged.
 */
describe("long-content stress (batch 47)", () => {
  it("toast message can shrink and wrap unbroken strings", () => {
    expect(read("src/components/ui/toast.tsx")).toContain(
      'className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]"',
    );
  });

  it("badge never exceeds its container and wraps long tags", () => {
    expect(read("src/components/ui/misc.tsx")).toContain(
      "inline-flex max-w-full items-center gap-1 break-words",
    );
  });

  it("stat card label, value and note all wrap", () => {
    const src = read("src/features/admin/shared.tsx");
    expect(src).toContain("break-words font-display text-[28px]");
    expect(src).toContain('className="mt-1.5 break-words text-sm text-ink-muted"');
  });

  it("customers desktop email cell wraps like the mobile card", () => {
    expect(read("src/app/(dashboard)/dashboard/customers/page.tsx")).toContain(
      '<span className="break-words text-sm text-ink-muted [overflow-wrap:anywhere]">{c.email}',
    );
  });

  it("account header and guest lines wrap long names/emails", () => {
    expect(read("src/app/(account)/account/page.tsx")).toContain(
      'className="mt-2 break-words text-ink-muted [overflow-wrap:anywhere]">{headerLine}',
    );
    expect(read("src/features/dashboard/live-orders.tsx")).toContain(
      'className="mt-0.5 break-words text-sm text-ink-muted"',
    );
    expect(read("src/features/dashboard/live-reservations.tsx")).toContain(
      'className="break-words font-semibold"',
    );
  });
});
