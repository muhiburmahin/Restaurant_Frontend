import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pageMetadata } from "@/lib/seo";
import PublicError from "@/app/(public)/error";
import AuthError from "@/app/(auth)/error";

/**
 * QA batch 38 (2026-12-19 01:30): error/loading coverage + SEO sweep.
 * Defects pinned here: public pages inherited the homepage OG title and
 * had no canonical; auth/account pages inherited homepage metadata and
 * token pages (reset/verify) were indexable; checkout was in the
 * sitemap; async public pages (home/about/careers/faq/press/privacy/
 * terms) had no loading skeleton; public/auth errors bubbled to the
 * root boundary and lost the shell.
 */
const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

const PUBLIC_PAGES = [
  "about", "careers", "catering", "contact", "events", "faq", "gallery",
  "gift-cards", "loyalty", "menu", "order", "owner-roi", "press",
  "privacy", "private-dining", "reservations", "terms", "track", "waitlist",
];

describe("pageMetadata helper", () => {
  it("pins canonical, OG and Twitter to the page itself", () => {
    const m = pageMetadata({ title: "Menu", description: "Dishes.", path: "/menu" });
    expect(m.title).toBe("Menu");
    expect(m.alternates?.canonical).toBe("/menu");
    expect(m.openGraph).toMatchObject({ title: "Menu · Ember & Oak", description: "Dishes.", url: "/menu" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Menu · Ember & Oak" });
    expect(m.robots).toBeUndefined();
  });

  it("noIndex adds robots noindex/nofollow", () => {
    const m = pageMetadata({ title: "Checkout", description: "Pay.", path: "/order", noIndex: true });
    expect(m.robots).toEqual({ index: false, follow: false });
  });
});

describe("SEO metadata coverage", () => {
  it("every public page uses pageMetadata with its own path", () => {
    for (const slug of PUBLIC_PAGES) {
      const src = read(`src/app/(public)/${slug}/page.tsx`);
      expect(src, slug).toContain("pageMetadata({");
      expect(src, slug).toContain(`path: "/${slug}"`);
    }
  });

  it("checkout and track are noindex; checkout is out of the sitemap", () => {
    expect(read("src/app/(public)/order/page.tsx")).toContain("noIndex: true");
    expect(read("src/app/(public)/track/page.tsx")).toContain("noIndex: true");
    expect(read("src/app/sitemap.ts")).not.toContain('"/order"');
    expect(read("src/app/sitemap.ts")).toContain('"/login"');
  });

  it("auth pages carry metadata via segment layouts; token pages noindex", () => {
    for (const slug of ["login", "register"]) {
      const src = read(`src/app/(auth)/${slug}/layout.tsx`);
      expect(src, slug).toContain("pageMetadata(");
      expect(src, slug).toContain(`path: "/${slug}"`);
    }
    for (const slug of ["reset-password", "verify-email"]) {
      expect(read(`src/app/(auth)/${slug}/layout.tsx`), slug).toContain("index: false");
    }
    expect(read("src/app/(account)/layout.tsx")).toContain("index: false");
    expect(read("src/app/(dashboard)/layout.tsx")).toContain("index: false");
  });

  it("home, dish and gallery declare canonical + OG url; root has Twitter card", () => {
    expect(read("src/app/(public)/page.tsx")).toContain('alternates: { canonical: "/" }');
    expect(read("src/app/(public)/menu/[slug]/page.tsx")).toContain("canonical: `/menu/${dish.slug}`");
    expect(read("src/app/(public)/gallery/[id]/page.tsx")).toContain("canonical: `/gallery/${img.id}`");
    expect(read("src/app/layout.tsx")).toContain('card: "summary_large_image"');
  });
});

describe("loading + error coverage", () => {
  it("loading.tsx exists for every async public segment and the public root", () => {
    for (const rel of [
      "src/app/(public)/loading.tsx",
      "src/app/(public)/about/loading.tsx",
      "src/app/(public)/careers/loading.tsx",
      "src/app/(public)/faq/loading.tsx",
      "src/app/(public)/press/loading.tsx",
      "src/app/(public)/privacy/loading.tsx",
      "src/app/(public)/terms/loading.tsx",
    ]) {
      expect(existsSync(path.join(root, rel)), rel).toBe(true);
      expect(read(rel), rel).toMatch(/Skeleton/);
    }
  });

  it("public/auth error boundaries keep the shell and leak no error detail", () => {
    for (const [Component, heading] of [
      [PublicError, "This page could not load."],
      [AuthError, "We could not load this page."],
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

  it("public pages use ISR/graceful API-down fallback instead of force-dynamic layout, and client chrome has no console.warn", () => {
    expect(read("src/app/(public)/layout.tsx")).not.toContain('force-dynamic');
    expect(read("src/app/(public)/privacy/page.tsx")).toContain("export const revalidate = 300");
    expect(read("src/app/(public)/terms/page.tsx")).toContain("export const revalidate = 300");
    expect(read("src/app/(public)/page.tsx")).toContain("export const revalidate = 60");
    expect(read("src/features/public-content/client.ts")).not.toContain("console.warn");
  });
});
