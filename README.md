# Ember & Oak — Restaurant Website Frontend

Next.js (App Router) + React + TypeScript + Tailwind CSS frontend for the
Ember & Oak restaurant portfolio demo. Design matches the finalized UI/UX
handover exactly (Charcoal #14100B / Warm Gold #C9A24B / Cream #F5EEDD,
Playfair Display + Inter).

## Run on Windows (or any OS)

1. Unzip this folder anywhere.
2. Copy `.env.example` to `.env` and set `NEXT_PUBLIC_API_BASE_URL`
   to your backend URL (default `http://localhost:4000`).
   For the demo you can leave it — pages show labelled **Sample data**
   when the backend is not reachable.
3. Install packages (npm only):

   ```
   npm install
   ```

4. Start the dev server:

   ```
   npm run dev
   ```

   Open http://localhost:3000

## Production build

```bash
# 1. Configure environment (set NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_SITE_URL)
cp .env.example .env

# 2. Install, build, and start
npm ci
npm run build
npm run start
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
npm ci
npm run build
npm run start
```

Required production environment variables:
- `NEXT_PUBLIC_API_BASE_URL` — Public HTTPS URL of the NestJS backend (e.g. `https://api.example.com`)
- `NEXT_PUBLIC_SITE_URL` — Public HTTPS URL of this frontend (e.g. `https://example.com`)
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` — Optional Stripe publishable key (`pk_live_...`, never a secret key)

## Checks

```
npm run typecheck
npm run lint
```

## Notes

- Backend is a separate NestJS project; this frontend only talks to it
  through `NEXT_PUBLIC_API_BASE_URL`.
- Guest reservation and ordering work without login (name + phone).
- Press quotes/awards and final Privacy/Terms copy are owner-supplied
  placeholders by design — replace before a real client launch.
- Photos: Pexels License (credited in the design handover). Replace with
  the client's own shoot at the same file names in `public/images/`.

## Routes

- Guest site: `/` home, `/menu`, `/order`, `/reservations`, `/waitlist`,
  `/gift-cards`, `/about`, `/contact`, `/gallery`, `/private-dining`,
  `/events`, `/catering`, `/loyalty`, `/careers`, `/press`, `/faq`,
  `/owner-roi`, `/privacy`, `/terms`
- Account: `/login`, `/register`, `/verify-email`, `/reset-password`, `/account`
- Dashboard: `/dashboard` (+ orders, reservations, menu-management,
  customers, staff, reports, settings, content, finance, operations).
  Old `/admin/*` links redirect to `/dashboard/*`.

## Colour grading

Default theme is the finalized design (Charcoal #14100B / Gold #C9A24B /
Cream #F5EEDD, light). In Dashboard → Settings → Theme colours the admin
can switch 6 presets (Ember & Oak, Midnight, Forest, Burgundy, Terracotta,
Mono), light/dark/system mode, or custom primary/accent/background with a
live WCAG AA contrast check. Choice persists on the device and posts to
the backend site-setting when the API is connected. Reset returns to default.

## Tests

```
npm test
```

See `docs/architecture.md`, `docs/caching-and-performance.md` and
`FINAL-REPORT.md` for structure, caching strategy and known limitations.
