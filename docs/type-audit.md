# TypeScript Type Audit — 2026-12-18

User order (Dec 18 21:40 Dhaka): types properly defined everywhere and
properly applied, A-to-Z analysis, then final zip. Three parallel workers
(lib/API, public features/components, dashboard/account/app) + coordinator
integration. UI/design unchanged; behaviour unchanged except untrusted
JSON/env/payloads are now validated instead of trusted.

## tsconfig strictness

Already on: `strict` (all strict-family flags), `forceConsistentCasingInFileNames`,
`isolatedModules`. Newly enabled this audit (0 errors each, verified):

- `noImplicitOverride`, `noFallthroughCasesInSwitch`,
  `noUncheckedSideEffectImports`, `noImplicitReturns`,
  `noUnusedLocals`, `noUnusedParameters`

Measured but NOT enabled (error counts after this audit, documented honestly):

- `noUncheckedIndexedAccess` — 117 errors. Most are array/record indexing
  in dashboard mappers and sample-data (lib/sample/*) access. Enabling needs a dedicated
  pass adding undefined handling at each site; not faked with assertions.
- `exactOptionalPropertyTypes` — 305 errors. Form state and DTO optional
  fields routinely assign explicit `undefined`; enabling needs optional-field
  redesign across forms/DTOs.
- `noPropertyAccessFromIndexSignature` — 1,516 hits, mostly `process.env`
  and record access; not a useful signal for this codebase.

## Escape hatches, before → after (whole project, workers' area counts)

| Pattern | Before | After |
|---|---|---|
| `any` type | 0 | 0 |
| `as unknown as` | 16 | 0 |
| Unsafe `as X` assertions | 17 (lib) + 24 (public) + ~35 (dashboard/app) | 2 (lib) + 0 (public) + 4 (dashboard/app), all justified + commented |
| Non-null `!` | 1 | 0 |
| `ts-ignore` / `ts-nocheck` | 0 | 0 |
| `ts-expect-error` | 0 | 4, deliberate negative type contracts in `tests/type-contracts.test.ts` |
| `eslint-disable` | 17 | 17, all React-Hooks/library justified in code comments |
| Untyped `JSON.parse` / fetch bodies | asserted/trusted | bound to `unknown`, narrowed by Zod schemas or `isRecord` guards |
| `Record<string,string>` error maps | 39 + 81 lines (public/dashboard) | keyed `Partial<Record<FieldUnion,string>>` / exact-key records; remainder is DOM-id field-error maps and entity-id state |
| Unvalidated `process.env` | 5+ accesses | Zod-validated `src/lib/env.ts`; sitemap/robots/layout consume `env.siteUrl` |

## Main fixes by area

- **lib/API**: new `guards.ts` (the one asserted type predicate) and
  `env.ts`; auth types are `z.infer` only, role/status are Prisma enum
  unions, `tokenType: "Bearer"`; login/register/refresh/me responses
  schema-validated (`BAD_RESPONSE` on malformed); error envelope narrowed
  field-by-field; `unwrapEnvelope(body, schema)` validating overload;
  label maps `satisfies Record<Enum,string>`; branded `Cents`/`Dollars`/
  `IsoDateString`; `Paginated<T>`; theme `TokenMap` exact 21 keys,
  `ThemeChoice.presetId: ThemePresetId`; `queryKeys` readonly.
- **Public features/components**: form values = `z.infer` everywhere
  (25 sites), submit payload DTOs distinct from form values, keyed error
  maps, real `ChangeEvent` handlers, TanStack Query generics on menu,
  discriminated unions for filters/state, Stripe adapter with official
  Element types (no `as unknown as StripeLike`), cart storage guard.
- **Dashboard/account/app**: admin API discriminated `SampleOr<T>`
  (16 `null as unknown as` gone), exact label↔backend-code records with
  `lookup` helper, `SettingsValues` exact form type, TanStack Table
  `ColumnDef<Row, unknown>` documented (heterogeneous column values),
  Next 16 Promise params/searchParams exact, guarded select handlers,
  error boundaries `Error & {digest?: string}`.
- **Sample data** is typed against domain types (`Dish[]`, `Review[]`, …),
  no sample-only loose shapes. 17 exported types are currently unused
  internally; they are public contract surface (backend enum unions, form
  input types) and are kept deliberately, not dead code.
- **Type tests**: `tests/type-contracts.test.ts` — compile-time
  `Expect<Equal<…>>` assertions (theme preset union, token keys, env,
  branded cents, pagination, auth/order/reservation unions) plus
  `@ts-expect-error` negative contracts, and runtime boundary tests.
  Checked by both `npm run typecheck` and vitest.

## Remaining justified assertions (6, each commented in code)

1. `src/lib/api/mappers.ts` — `Math.round(dollars*100) as Cents` (brand).
2. `src/lib/api/mappers.ts` — `data as T` in schema-less `unwrapEnvelope`
   (caller-asserted generic; schema overload exists and is used for auth).
3. `src/features/operations/api.ts` — `Object.entries(map) as [string,V][]`
   in `lookup` (entries are `[K,V]` by construction).
4. `src/features/operations/api.ts` — `settle` mapped-type result built
   key-by-key from `T`.
5–6. `src/features/admin/api.ts` — `{} as AccessMatrix<…>` and
   `{} as Record<M,AccessLevel>`, filled for every key before return.

Known remaining looseness (documented, not hidden): some display-label
view fields in `lib/types.ts` (`Dish.category`, admin status labels) stay
`string` because dashboard mappers produce display labels with an
open-ended fallback for future backend values; wire enums beside them are
exact unions. Generic `apiRequest<T>` callers still assert response
shapes; sensitive paths (auth) are schema-validated.

## Verification (coordinator, final gate)

- `npm run typecheck` PASS (with the 6 new strict flags)
- `npm run lint` PASS, 0 warnings
- `npm run test` PASS — 272/272 (26 files, incl. 6 new type-contract tests)
- `npm run build` PASS
- Demo smoke headless Chromium: 6 routes × 390/1440, zero horizontal
  overflow, zero console errors, sample label present

Honest progress: ~97% overall (unchanged headline — this audit closed
type-safety gaps, not the external blockers: Stripe live keys/webhook,
press/privacy/terms owner copy, real-device check).
