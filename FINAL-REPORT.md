# Ember & Oak Frontend — Final Report (first complete runnable version)

Honest status: this is the first complete runnable version, NOT a claim of
100% perfection. The user asked for 10–12h thorough work with 30-min
self-checks (cron ember-oak-frontend-30min-selfcheck) and gap-hunting after;
BUILD-LOG.md carries phase reports, honest % and remaining gaps for that
window. Nothing incomplete is marked complete below.

## Architecture
Next.js 16 App Router + React 19 + TypeScript strict + Tailwind v4 design
tokens. Server Components by default, client islands for interaction.
Parallel routing: root @modal intercepting dish/gallery; dashboard
@analytics + @notifications slots with loading/error/default each.
Route groups (public)/(auth)/(account)/(dashboard); proxy redirects
/admin/*→/dashboard/*, /story→/about, /visit→/contact. No BFF (not
justified — direct API calls, see docs/caching-and-performance.md).

## Structure / components / routes
166 source files, 44 page routes, 62 built pages. components/ui shadcn-style
(Radix Dialog), components/shared navbar/footer/sidebar/page-header/
breadcrumbs/theme-toggle/providers/dialogs/feedback, components/layouts
shells, 32 feature module folders covering every backend module (design-
frame-backed + system-consistent additions listed in docs/architecture.md),
lib/api/{client,server,errors,endpoints}, lib/theme, lib/query,
lib/validations, hooks/types/config, tests/.

## Libraries
next, react, tailwindcss, lucide-react, zod, clsx, tailwind-merge,
class-variance-authority, @tanstack/react-query, @tanstack/react-table v8
(pinned: v9 API incompatible), @radix-ui/react-dialog + slot, server-only.
Dev: typescript, eslint + eslint-config-next, vitest. No Redux/Zustand/Framer.

## Colour grading / theme
Default = finalized design exactly (Charcoal #14100B / Gold #C9A24B / Cream
#F5EEDD, light). 6 presets (Ember & Oak, Midnight, Forest, Burgundy,
Terracotta, Mono), each light+dark AA-checked (unit test), light/dark/system
toggle, custom primary/accent/background with live preview + AA contrast
check/warning, persist localStorage + POST /site-settings/theme when API
available, reset to default. No-flash init script, no hydration mismatch.

## Caching / cost
See docs/caching-and-performance.md: public content server-cached
(revalidate 300–3600s), private no-store with auth forwarding, TanStack
Query stale 60s/gc 5min/no-4xx-retry, no polling, no BFF hop, next/image
WebP/AVIF, self-hosted fonts, static generation where possible.

## Verified (this run)
- npm install (npm only, package-lock.json), typecheck PASS, lint PASS
  (0 errors/warnings), vitest 12/12 PASS, production build PASS (62 pages).
- Prod server route check: 20 key routes 200, unknown 404, 5 legacy
  redirects 308 to correct targets.
- Playwright responsive QA: widths 320/360/390/768/1024/1440 × 10 pages —
  0 horizontal overflow, 0 console errors. Screenshots reviewed 390/1440
  home, 390 dashboard, theme grading; nav-wrap + stepper-wrap + date-TZ
  defects found and fixed, rebuilt.
- Dish modal intercept verified in browser (dialog opens, URL updates);
  dark toggle verified; Forest preset switch verified (CSS var changes).

## Security review
No secrets in bundle (scan clean; only NEXT_PUBLIC_* URLs). JSON-LD +
theme-init are the only dangerouslySetInnerHTML (static/generated, no user
input). Redirects are fixed internal maps (no open redirect). Upload UI
validates type/size/alt client-side (server must re-validate). Demo payment
fields never send full card number (last4 only). Real auth = backend
httpOnly cookie; frontend stores no tokens.

## Limitations / remaining gaps (honest)
- Backend not connected yet: API-first with labelled Sample-data fallback;
  endpoint contracts assumed from handoff spec — must reconcile with the
  NestJS backend when it lands (auth/session, payments/Stripe, uploads).
- Press quotes/awards + Privacy/Terms final copy: owner/legal placeholders
  by design, never invented.
- Only 6 dish photos exist; other dishes use honest no-photo cards until
  client shoot. Two photo/dish mismatches noted in handover README.
- Proxy convention: migrated middleware.ts -> proxy.ts (Next 16) Dec 18
  04:00 self-check; build shows Proxy, redirects re-verified 308.
- PDF report export uses print view; server-generated PDF pending backend.
- Lighthouse/bundle budget + real-device QA still to run in the 30-min
  self-check window; visual comparison against every design-board frame
  (42+) not yet frame-by-frame — key frames (home/menu/reservations/
  dashboard/auth mobile) screenshot-checked.
- Theme custom colours: contrast warning shown, but admin can still apply
  below-AA custom colours (by design, with warning).
