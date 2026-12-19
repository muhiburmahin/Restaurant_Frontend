import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { AuthRole, AuthSession } from "@/lib/auth/session";
import { parseAuthSession } from "@/lib/auth/session";
import type { Env } from "@/lib/env";
import { env, parseOptionalUrl } from "@/lib/env";
import { dollarsToCents, paginationMeta, unwrapEnvelope } from "@/lib/api/mappers";
import type { ThemeChoice, ThemePresetId, TokenMap } from "@/lib/theme/presets";
import { DEFAULT_THEME, THEME_TOKEN_KEYS } from "@/lib/theme/presets";
import type { Cents, OrderStatus, Paginated, ReservationStatus } from "@/lib/types";

/**
 * Compile-time type contracts (type audit 2026-12-18). The Expect/Equal
 * assertions and @ts-expect-error lines are checked by `npm run typecheck`;
 * the runtime tests below prove the same contracts at the JSON boundary.
 * If a contract drifts, typecheck fails before runtime does.
 */
type Expect<T extends true> = T;
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type _ThemePresetIdIsExactUnion = Expect<
  Equal<ThemePresetId, "ember-oak" | "midnight" | "forest" | "burgundy" | "terracotta" | "mono">
>;
type _ThemeChoicePresetIsUnion = Expect<Equal<ThemeChoice["presetId"], ThemePresetId>>;
type _TokenMapKeysExact = Expect<Equal<keyof TokenMap, (typeof THEME_TOKEN_KEYS)[number]>>;
type _EnvApiBaseNullable = Expect<Equal<Env["apiBaseUrl"], string | null>>;
type _EnvSiteUrlString = Expect<Equal<Env["siteUrl"], string>>;
type _CentsIsBrandedNumber = Expect<Equal<Cents extends number ? true : false, true>>;
type _PaginatedShape = Expect<
  Equal<
    Paginated<number>,
    { items: number[]; meta: { page: number; limit: number; total: number } }
  >
>;
type _AuthRoleNotString = Expect<Equal<string extends AuthRole ? true : false, false>>;
type _OrderStatusNotString = Expect<Equal<string extends OrderStatus ? true : false, false>>;
type _ReservationStatusNotString = Expect<
  Equal<string extends ReservationStatus ? true : false, false>
>;

export type TypeContractAssertions = [
  _ThemePresetIdIsExactUnion,
  _ThemeChoicePresetIsUnion,
  _TokenMapKeysExact,
  _EnvApiBaseNullable,
  _EnvSiteUrlString,
  _CentsIsBrandedNumber,
  _PaginatedShape,
  _AuthRoleNotString,
  _OrderStatusNotString,
  _ReservationStatusNotString,
];

// Negative contracts: each line must be a compile error.
// @ts-expect-error plain number is not branded Cents
export const _badCents: Cents = 100;
// @ts-expect-error unknown preset id is not a ThemePresetId
export const _badPreset: ThemePresetId = "neon";
// @ts-expect-error arbitrary string is not an AuthRole
export const _badRole: AuthRole = "SUPERUSER";
// @ts-expect-error arbitrary string is not an OrderStatus
export const _badStatus: OrderStatus = "WHATEVER";

describe("type contracts at the JSON boundary", () => {
  it("default theme choice uses a real preset id", () => {
    expect(DEFAULT_THEME.presetId).toBe("ember-oak");
  });

  it("env values are validated, never raw strings passed through", () => {
    expect(parseOptionalUrl(undefined)).toBeNull();
    expect(parseOptionalUrl("")).toBeNull();
    expect(parseOptionalUrl("not a url")).toBeNull();
    expect(parseOptionalUrl("https://api.example.com/")).toBe("https://api.example.com");
    expect(typeof env.siteUrl).toBe("string");
  });

  it("dollarsToCents returns integer branded cents", () => {
    const cents: Cents = dollarsToCents(12.345);
    expect(Number.isInteger(cents)).toBe(true);
  });

  it("unwrapEnvelope with a schema validates instead of asserting", () => {
    const schema = z.object({ code: z.string() });
    expect(unwrapEnvelope({ success: true, data: { code: "EO-1" } }, schema)).toEqual({
      code: "EO-1",
    });
    expect(() => unwrapEnvelope({ success: true, data: { code: 42 } }, schema)).toThrow();
  });

  it("paginationMeta narrows unknown meta", () => {
    expect(paginationMeta({ meta: { page: 2, limit: 100, total: 250 } })).toEqual({
      page: 2,
      limit: 100,
      total: 250,
    });
    expect(paginationMeta({ meta: "nope" })).toBeNull();
  });

  it("stored auth session is parsed, role/status are enum unions", () => {
    const session: AuthSession | null = parseAuthSession({
      tokens: {
        accessToken: "a",
        refreshToken: "r",
        tokenType: "Bearer",
        expiresIn: "3600",
      },
      user: { id: "1", email: "o@example.com", role: "OWNER", status: "ACTIVE" },
    });
    expect(session?.user.role).toBe("OWNER");
    expect(parseAuthSession({ tokens: { accessToken: 42 } })).toBeNull();
  });
});
