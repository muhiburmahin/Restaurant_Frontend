# Caching strategy & performance / server-cost report

Backend (NestJS) is the source of truth. No BFF/proxy layer: the frontend
calls the API directly (server client from Server Components, browser client
from client components), so there is no extra hop to pay for or maintain.
No polling anywhere; live panels refresh on navigation/mutation invalidation.

## Why server vs client, per data category

| Data | Where fetched | Cache | Why |
|---|---|---|---|
| Menu, categories, dish detail | Server Component (`lib/api/server.ts`) | revalidate 300s | Public, changes rarely, SEO-critical, protects backend from per-visitor hits |
| Restaurant profile, suites, gallery | Server | revalidate 3600s | Near-static content |
| Reviews, events | Server | revalidate 600s | Public, changes occasionally |
| Menu (client refresh) | TanStack Query `["menu","items"]`, SSR initialData | stale 60s, gc 5min | Instant first paint from SSR, background freshness, no duplicate fetch on mount within stale window |
| Reservations/orders/account (private) | Browser client / server no-store | never cached | Per-user data must never leak across users via shared cache; auth cookie forwarded server-side only |
| Dashboard stats/panels | Server slots + client mutations | no-store / query invalidation | Operational data must be current; parallel slots isolate slow panels |
| Mutations (book/order/enquiry) | Browser client POST | n/a | User action; exact errors; double-submit guards; no optimistic writes for money/bookings (only safe local UI state) |

Retry policy: TanStack Query never retries permanent 4xx (400/401/403/404) —
retrying those only burns backend cost. Max 2 retries on network/5xx.
Timeouts: server 2.5s, browser 4–6s via AbortSignal, then labelled Sample
fallback in demo mode (production should surface the error instead — see
FINAL-REPORT limitations).

## Cost / performance choices

- Server Components by default; client JS only at interactive islands
  (forms, cart, filters, dashboard tables, theme).
- Parallel routes: dish/gallery modals reuse the page payload; dashboard
  @analytics/@notifications load independently with skeletons.
- Images: WebP originals via next/image (AVIF/WebP variants, responsive
  sizes, lazy except hero priority, aspect boxes reserved — no CLS).
- Fonts: next/font self-hosted Playfair + Inter, swap, subset latin.
- No Redux/Zustand/Framer: React state + TanStack Query + CSS motion
  (reduced-motion respected) keeps the bundle lean.
- Bundle audit (QA batch 34, Dec 18): TanStack Query scoped to /menu,
  Stripe/Radix/cart-drawer dynamic, form zod schemas dynamic-imported
  on submit where the form is not the page's whole job. `lib/auth/
  session.ts` and `lib/env.ts` are deliberately zod-free hand parsers:
  they are statically imported via the API client/config that the
  navbar/footer pull into every route, and zod schemas there put the
  ~53KB zod chunk in every page's initial JS (removed; home initial
  JS 774KB -> 720KB raw). Keep them zod-free — guard:
  tests/bundle-audit.test.ts. (Batch 36 split content-slots so
  /press + /privacy dropped zod; batch 37 split sample-data into
  per-domain lib/sample/* modules so FAQ/account/dashboard demo
  fallbacks no longer ship sibling sample collections — guard:
  tests/sample-data-split.test.ts.)
- Static generation where possible (dish/gallery detail params, sitemap,
  robots); dynamic only where data is private or interactive.
- Tailwind v4 utilities generated from design tokens; no CSS framework bloat
  beyond used classes.

## To verify on a real deployment

- Lighthouse (mobile) on Home/Menu/Reservations; bundle analysis
  (`next build` output); API cache hit-rate once backend is connected;
  image CDN behaviour on the chosen host.
