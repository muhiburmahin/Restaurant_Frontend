import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_ORDERS, ADMIN_RESERVATIONS } from "@/lib/sample/admin";
import { CAREERS } from "@/lib/sample/careers";
import { CUSTOMERS } from "@/lib/sample/customers";
import { ENQUIRIES } from "@/lib/sample/enquiries";
import { EVENTS } from "@/lib/sample/events";
import { FAQS } from "@/lib/sample/faqs";
import { GALLERY } from "@/lib/sample/gallery";
import { CATEGORIES, DISHES } from "@/lib/sample/menu";
import { REVIEWS, REVIEW_DISTRIBUTION } from "@/lib/sample/reviews";
import { SUITES } from "@/lib/sample/suites";
import { WAITLIST } from "@/lib/sample/waitlist";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(path.join(dir, e.name))
      : /\.(ts|tsx)$/.test(e.name)
        ? [path.join(dir, e.name)]
        : [],
  );

/**
 * QA batch 37 (2026-12-19 01:00): sample-data per-domain split
 * (batch 34 remainder). The single lib/sample-data module shipped
 * every sibling collection in the initial JS of any client
 * component importing one of them (faq-explorer FAQS, careers
 * CAREERS, waitlist-form WAITLIST, dashboard demo fallbacks).
 * Collections now live in lib/sample/<domain>.ts, imported
 * directly; there is no barrel to defeat the split.
 */
describe("sample-data per-domain split guards", () => {
  it("no barrel module and nothing imports one", () => {
    expect(existsSync(path.join(root, "src/lib/sample-data.ts"))).toBe(false);
    const barrel = /from "@\/lib\/sample-data"|import\("@\/lib\/sample-data"\)/;
    for (const file of [...walk("src"), ...walk("tests")]) {
      if (file.endsWith("sample-data-split.test.ts")) continue;
      expect(read(file), file).not.toMatch(barrel);
    }
  });

  it("client components import their domain module directly", () => {
    const barrel = /lib\/sample-data/;
    for (const file of walk("src")) {
      const text = read(file);
      if (text.startsWith('"use client"')) {
        expect(text, file).not.toMatch(barrel);
      }
    }
    expect(read("src/features/faq/faq-explorer.tsx")).toContain(
      'from "@/lib/sample/faqs"',
    );
    expect(read("src/features/careers/careers.tsx")).toContain(
      'from "@/lib/sample/careers"',
    );
    expect(read("src/features/reservations/waitlist-form.tsx")).toContain(
      'from "@/lib/sample/waitlist"',
    );
    // Browser menu refresh lazy-loads dishes only, not all collections.
    expect(read("src/lib/api/client.ts")).toContain(
      'await import("@/lib/sample/menu")',
    );
  });

  it("domain modules import nothing but types", () => {
    for (const file of walk("src/lib/sample")) {
      const imports = [...read(file).matchAll(/from "([^"]+)"/g)].map(
        (m) => m[1],
      );
      for (const spec of imports) {
        expect(spec, file).toBe("../types");
      }
    }
  });

  it("faq/careers/waitlist modules carry no sibling collections", () => {
    const siblings = [
      "Ember Steak", // menu
      "maya@example.com", // customers
      "EO-RES-7318", // admin reservations
      "Hearth Suite", // suites
    ];
    for (const mod of ["faqs", "careers", "waitlist"]) {
      const text = read(`src/lib/sample/${mod}.ts`);
      for (const marker of siblings) {
        expect(text, `${mod} must not contain ${marker}`).not.toContain(
          marker,
        );
      }
    }
    expect(read("src/lib/sample/faqs.ts")).not.toContain("Line Cook");
    expect(read("src/lib/sample/careers.ts")).not.toContain(
      "Do I need an account",
    );
    expect(read("src/lib/sample/waitlist.ts")).not.toContain("Line Cook");
  });

  it("split lost no rows", () => {
    expect(CATEGORIES).toHaveLength(5);
    expect(DISHES).toHaveLength(12);
    expect(REVIEWS).toHaveLength(8);
    expect(REVIEW_DISTRIBUTION).toHaveLength(5);
    expect(SUITES).toHaveLength(3);
    expect(GALLERY).toHaveLength(9);
    expect(EVENTS).toHaveLength(4);
    expect(ADMIN_RESERVATIONS).toHaveLength(5);
    expect(ADMIN_ORDERS).toHaveLength(4);
    expect(CUSTOMERS).toHaveLength(4);
    expect(ENQUIRIES).toHaveLength(4);
    expect(WAITLIST).toHaveLength(3);
    expect(CAREERS).toHaveLength(3);
    expect(FAQS).toHaveLength(7);
  });
});
