import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AccountSkeleton,
  DashboardSkeleton,
  PublicCardsSkeleton,
  PublicDetailSkeleton,
  PublicFormSkeleton,
} from "@/components/shared/skeletons";
import DashboardError from "@/app/(dashboard)/dashboard/error";
import AccountError from "@/app/(account)/account/error";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("route loading skeletons", () => {
  const cases: [string, string][] = [
    ["dashboard", renderToStaticMarkup(createElement(DashboardSkeleton))],
    ["account", renderToStaticMarkup(createElement(AccountSkeleton))],
    ["public cards", renderToStaticMarkup(createElement(PublicCardsSkeleton, { eyebrow: "Menu", label: "Loading the menu" }))],
    ["public form", renderToStaticMarkup(createElement(PublicFormSkeleton, { eyebrow: "Reservations", label: "Loading the booking form" }))],
    ["public detail", renderToStaticMarkup(createElement(PublicDetailSkeleton, { label: "Loading this dish" }))],
  ];

  it.each(cases)("%s announces loading and is not interactive", (_name, html) => {
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/class="sr-only">Loading/);
    // Decorative bars are hidden from AT and use the design-system shimmer
    // (which stops under prefers-reduced-motion in global.css).
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("skeleton");
    expect(html).not.toMatch(/<button|<input|<a /);
  });

  it("dashboard/account skeletons reuse Panel/StatCard tokens", () => {
    for (const [, html] of cases.slice(0, 2)) {
      expect(html).toContain("border-line");
      expect(html).toContain("bg-surface/60");
      expect(html).toContain("rounded-lg");
    }
  });

  it("loading.tsx exists for dashboard, account and public data pages", () => {
    for (const rel of [
      "src/app/(dashboard)/dashboard/loading.tsx",
      "src/app/(account)/account/loading.tsx",
      "src/app/(public)/menu/loading.tsx",
      "src/app/(public)/menu/[slug]/loading.tsx",
      "src/app/(public)/gallery/loading.tsx",
      "src/app/(public)/gallery/[id]/loading.tsx",
      "src/app/(public)/events/loading.tsx",
      "src/app/(public)/private-dining/loading.tsx",
      "src/app/(public)/reservations/loading.tsx",
      "src/app/(public)/waitlist/loading.tsx",
    ]) {
      expect(existsSync(path.join(root, rel)), rel).toBe(true);
    }
  });
});

describe("dashboard/account error boundaries", () => {
  it("render an honest retry (role=alert, no leaked error message)", () => {
    for (const [Component, heading] of [
      [DashboardError, "This section could not load."],
      [AccountError, "We could not load your account."],
    ] as const) {
      const html = renderToStaticMarkup(
        createElement(Component, { error: new Error("secret backend detail"), retry: () => {} }),
      );
      expect(html).toContain('role="alert"');
      expect(html).toContain(heading);
      expect(html).toContain("Try again");
      expect(html).not.toContain("secret backend detail");
    }
  });
});

describe("prefetch policy", () => {
  it("sidebar never prefetches dashboard routes", () => {
    const sidebar = read("src/components/shared/sidebar.tsx");
    expect(sidebar).toContain('href="/dashboard" prefetch={false}');
    expect(sidebar).toContain("href={item.href} prefetch={false}");
  });

  it("footer never prefetches; navbar only skips /account", () => {
    expect(read("src/components/shared/footer.tsx")).toContain("href={l.href} prefetch={false}");
    const navbar = read("src/components/shared/navbar.tsx");
    expect(navbar).toContain('href="/account" prefetch={false}');
    expect(navbar).toContain('item.href === "/account" ? false : undefined');
    // Main public nav keeps the default prefetch (no prefetch={false} on it).
    expect(navbar).not.toContain("href={item.href} prefetch={false}");
  });
});
