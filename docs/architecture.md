# Architecture

Next.js App Router + React + TypeScript (strict) + Tailwind v4 tokens.
Design source: Ember & Oak production handover (42+ frames). Default theme
is the finalized design exactly; colour grading presets/custom are an
admin-controlled layer on top (Dashboard → Settings → Theme colours).

## Routes

- `(public)` — home, menu + dish detail, order/checkout, reservations,
  waitlist, gift-cards, about (story/chef), contact (visit), gallery +
  lightbox, private-dining, events, catering, loyalty, careers, press,
  faq, owner-roi, privacy, terms.
- `(auth)` — login, register, verify-email, reset-password.
- `(account)` — account (bookings/orders/loyalty/gift/preferences).
- `(dashboard)` — dashboard home with `@analytics` + `@notifications`
  parallel slots; dashboard/{orders,reservations,menu-management,customers,
  staff,reports,settings,content,finance,operations}.
- Root `@modal` parallel slot: intercepting `(.)menu/[slug]` dish modal and
  `(.)gallery/[id]` lightbox, `default.tsx` + `[...catchAll]` null;
  direct visit renders full pages.
- `proxy.ts` (Next 16 proxy convention): /admin/* → /dashboard/*, /story → /about, /visit → /contact (308).
- `sitemap.ts`, `robots.ts`, `not-found.tsx`, `error.tsx`, `global-error.tsx`.

## Layers

- `components/ui` shadcn-style primitives (Radix Dialog), `components/shared`
  navbar/footer/sidebar/page-header/breadcrumbs/theme-toggle/providers/
  dialogs/feedback, `components/layouts` shells.
- `features/*` one folder per backend module (32 modules; index.ts notes
  coverage) — thin `page.tsx` files import feature components where the
  page is interactive.
- `lib/api/{client,server,errors,endpoints}` hybrid fetching (see
  caching-and-performance.md), `lib/theme` presets+contrast, `lib/query`
  TanStack Query config, `lib/validations` Zod schemas, `lib/auth` demo
  session helpers (real session = backend httpOnly cookie).
- TanStack Query for client server-state, TanStack Table v8 for dashboard
  tables (sort/search/pagination/column visibility, mobile labelled cards).

## Module coverage

Design-frame-backed: home, menu, checkout, reservations, waitlist,
gift-cards, story, gallery, private dining, events, catering, visit,
loyalty, careers, press, faq, owner-roi, account, auth, admin dashboard/
reports/reservations/orders/menu/customers/enquiries/reviews/settings.
System-consistent additions (no design frame, same tokens/components):
staff & roles/invites/sessions, content & site settings/locations/hours/
special dates/service periods/gallery manager/FAQ manager/press items/
team-timeline/newsletter/applications, finance payments/attempts/refunds/
gift+loyalty ledgers/tax-fee/export jobs, operations tables/areas/
combinations/suppliers/checklist/feature flags/audit log/notification
templates+logs/media uploads/promo codes/contact messages/consent records.
