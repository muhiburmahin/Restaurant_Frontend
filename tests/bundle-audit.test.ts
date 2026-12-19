import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  parseAuthSession, parseAuthTokens, parseAuthUser,
} from "@/lib/auth/session";
import { parseOptionalUrl } from "@/lib/env";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 34 (2026-12-18 23:30): bundle/JS audit, prod build +
 * SSR script inventory per route (qa-batch34-bundle/, SUMMARY.md,
 * metrics-pre.json / metrics-post.json).
 *
 * Defect: the ~53KB zod chunk was in the initial JS of EVERY route
 * (home/menu/gallery/login/dashboard/...), because lib/auth/session
 * and lib/env carried zod schemas and are statically imported via
 * the browser API client / API config, which the navbar/footer pull
 * into every page. That defeated the deliberate dynamic-import of
 * the validation schemas on home/auth/account ("keep the ~55KB zod
 * chunk out of the initial load" — newsletter-form). Fix: session
 * and env are zod-free hand parsers preserving the schemas'
 * catch/default semantics exactly, pinned below against the old
 * zod schemas. Form validation still uses zod, lazy where it was.
 */
describe("bundle audit guards", () => {
  it("session and env stay zod-free (initial bundle of every route)", () => {
    for (const file of ["src/lib/auth/session.ts", "src/lib/env.ts"]) {
      expect(read(file), file).not.toMatch(/from "zod"/);
    }
    // The static chain that dragged zod into the site chrome.
    expect(read("src/lib/api/client.ts")).not.toMatch(/Schema/);
    expect(read("src/features/home/newsletter-form.tsx")).toContain(
      'await import("@/lib/validation/schemas")',
    );
  });

  it("TanStack Query stays scoped to /menu, Stripe stays dynamic", () => {
    expect(read("src/components/shared/providers.tsx")).not.toContain(
      "QueryProvider",
    );
    expect(read("src/app/(public)/menu/page.tsx")).toContain("QueryProvider");
    expect(read("src/features/payments/stripe.ts")).toContain(
      'import("@stripe/stripe-js/pure")',
    );
    for (const file of [
      "src/features/checkout/checkout-form.tsx",
      "src/features/gift-cards/gift-card-wizard.tsx",
      "src/features/events/events-board.tsx",
    ]) {
      expect(read(file), file).toContain("dynamic(");
    }
  });

  // The pre-fix zod schemas, kept here as the equivalence oracle.
  const roleSchema = z.enum([
    "OWNER", "ADMIN", "MANAGER", "HOST", "KITCHEN", "STAFF", "CUSTOMER",
  ]);
  const userSchema = z.object({
    id: z.string().default("").catch(""),
    email: z.string().default("").catch(""),
    phone: z.string().nullable().default(null).catch(null),
    firstName: z.string().default("").catch(""),
    lastName: z.string().nullable().default(null).catch(null),
    role: roleSchema.catch("CUSTOMER"),
    roles: z.array(roleSchema).catch([]),
    permissions: z.array(z.string()).catch([]),
    status: z.enum(["ACTIVE", "INVITED", "DEACTIVATED"]).catch("ACTIVE"),
    emailVerified: z.boolean().catch(false),
    createdAt: z.string().default("").catch(""),
  });
  const tokensSchema = z.object({
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
    tokenType: z.literal("Bearer").catch("Bearer"),
    expiresIn: z.union([z.string(), z.number()]).transform(String).catch(""),
  });
  const sessionSchema = z.object({
    user: userSchema.default(() => userSchema.parse({})),
    tokens: tokensSchema,
  });
  const zodParse = <T>(schema: z.ZodType<T>, value: unknown): T | null => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : null;
  };

  it("parseAuthUser matches the old zod schema field by field", () => {
    const cases: unknown[] = [
      {},
      { id: "u1", email: "a@b.co", phone: "+1", firstName: "A", lastName: "B",
        role: "OWNER", roles: ["OWNER", "ADMIN"], permissions: ["x"],
        status: "INVITED", emailVerified: true, createdAt: "2026-01-01" },
      { id: 42, phone: 7, role: "SUPERUSER", roles: ["OWNER", "NOPE"],
        permissions: ["ok", 3], status: "BANNED", emailVerified: "yes" },
      { roles: "OWNER", permissions: null, phone: null, lastName: undefined },
      null, "user", 42, [],
    ];
    for (const c of cases) {
      expect(parseAuthUser(c)).toEqual(zodParse(userSchema, c));
    }
  });

  it("parseAuthTokens / parseAuthSession match the old zod schemas", () => {
    const tokenCases: unknown[] = [
      { accessToken: "a", refreshToken: "r", tokenType: "Bearer", expiresIn: "15m" },
      { accessToken: "a", refreshToken: "r", expiresIn: 900 },
      { accessToken: "a", refreshToken: "r", tokenType: "Basic", expiresIn: true },
      { accessToken: "", refreshToken: "r" },
      { accessToken: "a" },
      { accessToken: 42, refreshToken: "r" },
      null, "tokens",
    ];
    for (const c of tokenCases) {
      expect(parseAuthTokens(c)).toEqual(zodParse(tokensSchema, c));
    }
    const sessionCases: unknown[] = [
      { user: { id: "u1", role: "HOST" },
        tokens: { accessToken: "a", refreshToken: "r" } },
      { tokens: { accessToken: "a", refreshToken: "r", expiresIn: 60 } },
      { user: "nope", tokens: { accessToken: "a", refreshToken: "r" } },
      { user: null, tokens: { accessToken: "a", refreshToken: "r" } },
      { user: {}, tokens: { accessToken: "", refreshToken: "r" } },
      null, {},
    ];
    for (const c of sessionCases) {
      expect(parseAuthSession(c)).toEqual(zodParse(sessionSchema, c));
    }
  });

  it("parseOptionalUrl keeps the old env schema semantics", () => {
    expect(parseOptionalUrl(undefined)).toBeNull();
    expect(parseOptionalUrl("")).toBeNull();
    expect(parseOptionalUrl("   ")).toBeNull();
    expect(parseOptionalUrl("https://api.example.com/")).toBe(
      "https://api.example.com",
    );
    expect(parseOptionalUrl(" http://localhost:4000/// ")).toBe(
      "http://localhost:4000",
    );
    expect(parseOptionalUrl("not a url")).toBeNull();
    expect(parseOptionalUrl("://missing-scheme")).toBeNull();
  });
});
