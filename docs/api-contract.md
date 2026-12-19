# Ember & Oak — Reconciled Frontend ↔ Backend API Contract

Reconciled 2026-12-18 (Asia/Dhaka) by diffing every frontend API call
against the actual NestJS backend source (read-only) and fixing the
frontend to match. No UI redesign: view models, pages and copy stay;
translation lives in `src/lib/api/{config,endpoints,errors,mappers,client,server}.ts`
plus call-site payload/error handling.

**Backend evidence base**

- Real backend source: `restaurant-platform-build/restaurant-platform/apps/api/`
  (controllers in `src/modules/**`, Zod validation, `docs/api/README.md`,
  `docs/api/FRONTEND-INTEGRATION.md`, `docs/api/openapi.json` — 271 paths /
  379 operations). The path named in the task
  (`restaurant-website-backend-build/`) is an empty skeleton (no `src` code);
  the cycle log confirms `apps/api` holds the real code. Backend was still
  being edited during reconciliation, so re-check `openapi.json` drift
  (`npm run docs:openapi:check` on the backend) before launch.
- Frontend evidence: `src/lib/api/*`, every `apiPost`/`submitEnquiry`/
  server-fetch call site, `src/lib/types.ts`, `src/lib/sample/*`,
  validation schemas, `.env.example`.

## Diff summary counts

58 grouped mismatches found (numbered in "Mismatch register" below):

| Status | Count | Meaning |
|---|---|---|
| **frontend-fixed** | 37 | Frontend now matches backend truth |
| **partially-fixed** | 10 | Wired/honest, with a named remainder (Stripe.js, UI copy, sample ids, per-intent idempotency, worker-owned files) |
| **remaining** | 11 | Backend-missing, worker-owned, or coordinator-decision items — listed explicitly, never faked |

**Big-gap push #2 update (2026-12-18 ~16:10–16:35 Dhaka):** the
not-wired surfaces below were wired to the real backend (dashboard/admin
data + mutations, account, staff accept-invite + newsletter
confirm/unsubscribe pages, careers list, public content/theme/restaurant
reads, reservation availability, order quote + promo validate, theme
write, reports/exports, skeletons/prefetch). Demo mode still labelled
sample; configured backend = real data/errors. OpenAPI drift re-check:
**no endpoint drift** (still 271 paths / 379 operations, zero controllers
changed since reconciliation). Verification: typecheck + lint clean,
vitest 175/175 (16 files), production build PASS (65 static pages incl.
3 new token routes), headless demo smoke 28 routes x 390/1440 all 200,
zero overflow, zero console errors, sample labels intact. Remaining
not-wired items are listed in the rewritten section below; backend-missing
list is unchanged.

Endpoint status legend: **matched** (already agreed / now agrees with no
shape change needed at the call site beyond transport), **frontend-fixed**,
**backend-missing** (UI needs it, backend has no such endpoint),
**not-wired** (backend has it, frontend UI still sample/local).

## Global transport (backend truth → frontend now)

- **Base URL + prefix**: API origin from `NEXT_PUBLIC_API_BASE_URL`
  (server override `API_BASE_URL`); every feature path carries `/api/v1`
  (`src/lib/api/endpoints.ts`). Health probes `/health/live|ready` sit
  outside the prefix and are unused by the frontend.
- **Demo mode**: no backend configured (env empty/unset) ⇒ labelled
  sample fallback, no fetch attempted. Backend configured ⇒ real
  errors surface. `.env.example` now defaults to demo (empty).
- **Envelope**: success `{ success:true, data, requestId }` unwrapped in
  both clients; error `{ success:false, statusCode, code, errorCode,
  message, details?, requestId, path, timestamp }` parsed into
  `ApiError { status, code, fieldErrors, requestId, details }`.
  Validation `details:[{field,messages[]}]` and field-scoped
  `details:{field,...}` map to form fields (`mapFieldErrors`).
  Backend message is shown verbatim; the old blanket 401 rewrite is
  gone (it hid `INVALID_CREDENTIALS`). 5xx toasts append `requestId`.
- **Error masking fixed (critical)**: both clients previously caught
  every failure (400/401/409/422/500/timeout) and returned sample
  success — a wrong password signed in. Now, with a backend
  configured, non-2xx, timeout and network failures throw `ApiError`;
  callers toast the exact message and set field errors. Server GETs
  throw to the route error boundary (dish 404 ⇒ `data:null` ⇒
  `notFound()`). Sample fallback happens **only** in demo mode and
  stays labelled (`isSample` / Sample badges as before).
- **Auth**: Bearer JWT, **no cookies anywhere** (frontend previously
  assumed an httpOnly `session` cookie and sent `credentials:"include"`).
  Access token attached to mutations + authenticated reads, never to
  public GETs (would bypass the backend public cache). One serialised
  refresh on 401 + one retry; refresh failure clears the session.
  Token storage: `sessionStorage` + in-memory cache
  (`src/lib/auth/session.ts`) — coordinator decision, see below.
- **Money**: integer cents in every backend payload (`*Cents`);
  frontend view models stay in dollars, converted in `mappers.ts`.
  Client totals/prices are never sent; the server prices everything.
- **Lists/pagination**: `?page&limit` (limit ≤100), `?sort=field:desc`,
  `?search=`; list `data:{items,meta}`. Load-more (push #3) appends
  page 2+ with the same sort/filter params, deduped by id, on
  dashboard reservations/waitlist/orders/enquiries/reviews/customers/
  menu items+categories/staff/content (blocks/gallery/faq/team/
  timeline/newsletter)/finance (payments/gift cards/loyalty members/
  export jobs)/operations (audit/notification logs/media/messages/
  promos/suppliers/templates/exports) and account bookings/orders/
  loyalty transactions; public gallery/events page via `?pages=N`
  server fetches. Demo mode shows no pager (sample total = sample
  length). Still capped with an honest note: overview live panels,
  areas/tables/combinations, finance attempts/refunds + per-card/
  per-member ledgers, public reviews strip, FAQ/careers roles.
- **Validation**: strict Zod DTOs — unknown properties are rejected
  (400, never 422). Optional fields are omitted when blank, never
  sent as `""`/extra keys.
- **Idempotency**: `Idempotency-Key` auto-minted per call for orders,
  reservations, gift-card orders, enquiries, event bookings and career
  applications. Remainder: key is per call, not per user intent, so a
  manual retry after an ambiguous failure mints a new key.
- **Time**: ISO-8601 UTC instants; business dates `YYYY-MM-DD`;
  wall-clock times in restaurant timezone (`America/New_York` seeded).
  Reservation `time` is 24h `HH:MM`; gift `scheduledAt` is sent as a
  full ISO instant with offset.
- **CORS**: backend allowlist (`CORS_ORIGINS`, credentials allowed but
  unused now that auth is Bearer). Frontend origin must be listed.

## Auth & session

Backend: Argon2id, access JWT ~15m, rotating refresh (30d, reuse
revokes the family), lockout after 5 failures (429 `ACCOUNT_LOCKED`),
unknown email ≡ wrong password (401 `INVALID_CREDENTIALS`), register
returns tokens before verification, welcome points on verification.

| Endpoint | Frontend usage | Backend evidence | Status |
|---|---|---|---|
| `POST /api/v1/auth/login` `{email,password}` → `{user,tokens}` | `login()` stores tokens, routes to `/account`; failure toasts exact message, no sign-in | `auth.controller.ts`, `auth.validation.ts` | frontend-fixed |
| `POST /api/v1/auth/register` `{firstName,lastName?,email,phone?,password}` | Full name split; `consent` no longer sent (strict DTO); tokens stored | `RegisterDto` | frontend-fixed |
| `POST /api/v1/auth/forgot-password` `{email}` | Login panel + reset page; non-leaking copy kept | `ForgotPasswordDto` | frontend-fixed |
| `POST /api/v1/auth/reset-password` `{token,password}` | Token from `?token=` or paste; field errors mapped | `ResetPasswordDto` | frontend-fixed |
| `POST /api/v1/auth/verify-email` `{token}` | Link token (`?token=`) submitted; code field remains for demo / pasted token. UI copy still says "6-digit code" — copy remainder | `VerifyEmailDto`, `auth-email-tokens.ts` (24h link) | partially-fixed |
| `POST /api/v1/auth/resend-verification` (Bearer, no body) | Was `POST /auth/verify-email/resend {email}`; now authenticated, no body | `auth.controller.ts` `@AuthenticatedOnly` | frontend-fixed |
| `POST /api/v1/auth/refresh` `{refreshToken}` → flat token pair | Serialised single-flight in client; rotation replaces both tokens | `FRONTEND-INTEGRATION.md` §2 | frontend-fixed (new wiring) |
| `POST /api/v1/auth/logout` (Bearer, `{refreshToken?}`) | Account "Sign out" revokes + always clears locally | `LogoutDto` | frontend-fixed (new wiring) |
| `GET /api/v1/auth/me` → `PublicUserDto` | Account guard validates session when backend configured; no session ⇒ `/login`. Demo mode unguarded (labelled sample) | `PublicUserDto` | frontend-fixed (new wiring) |
| `PATCH/DELETE /auth/me`, `POST /auth/change-password` | All wired (Dec 18 follow-up): Profile panel PATCHes changed fields only `{firstName?, lastName?, phone?}` (phone normalised, cannot be cleared; email read-only); Change-password panel POSTs `{currentPassword, newPassword}` (confirm + differs-from-current checked client-side; backend revokes ALL sessions ⇒ success clears session → `/login`); DELETE password modal. Demo = labelled sample/local; configured = real calls, backend field errors verbatim | `UpdateProfileDto`/`ChangePasswordDto`, `auth-account.ts` | frontend-fixed |

Guest flows: name + phone required, email optional (reservations,
orders, waitlist, enquiries, gift, events, careers) — matched after
payload fixes below. Guest lookup/mutation needs code + phone.

## Public reads (server components + menu browser)

| Endpoint | Frontend usage | Mapping | Status |
|---|---|---|---|
| `GET /api/v1/public/menu` (tree: menus/sections/categories/items) | `getDishes()` + `getCategories()` + browser `fetchMenuItems()`; replaces invented `/menu/dishes` + `/menu/categories` | `mapMenuTree`: `priceCents`→dollars, `dietaryTags/allergens/badges/orderableFor` enums→labels, `soldOut`, category id/label/count; `costPrice` never mapped (not in public payload) | frontend-fixed |
| `GET /api/v1/public/menu/items/:slug` | `getDish()`; 404 ⇒ null ⇒ `notFound()` | `mapDishDetail` | frontend-fixed |
| `GET /api/v1/public/reviews?limit=100` | Home pinned strip | `mapReviews`: `authorName/body/source/isVerified/isPinned/dishTags`; public list is published-only server-side | frontend-fixed |
| `GET /api/v1/public/private-dining` | Home + private-dining suites | `mapSuites`: capacities, `minimumSpendCents/roomFeeCents`, `hoursLabel` | frontend-fixed |
| `GET /api/v1/public/gallery?limit=100` | Home/gallery/detail | `mapGallery`: `imageUrl/imageAlt`, category enum `FOOD\|ROOM\|BAR\|EVENTS`→labels | frontend-fixed |
| `GET /api/v1/public/events?limit=100` | Events page | `mapEvents`: `startsAt`→date/time (restaurant tz), tier `priceCents`→`pricePerPerson` + `tiers[]`, category/status enums | frontend-fixed |
| `GET /api/v1/public/restaurant` | Consumed by navbar/footer/sticky-bar/visit + press/legal/faq/about (name/phone/address/hours/walk-in/policies); rating/review-count/kitchen-close not served, stay sample constants | profile/location/walk-in wait/tax milli-percent merged | frontend-fixed |
| `GET /api/v1/public/theme` | Fetched on public load, preset/custom colours applied; per-device mode stays local | `{active,presets}` | frontend-fixed |
| `GET /api/v1/public/content/:key` | PRIVACY/TERMS (+ generic getter HOME etc.) wired, backend wins over local slots; seed sample blocks treated as placeholder | Keys `HOME…ANNOUNCEMENT` (no FAQ key) | frontend-fixed |

Browser menu refresh no longer silently swaps live SSR dishes for
sample dishes: configured-backend failures throw, TanStack Query
keeps SSR data and records the error. Demo mode returns sample.

## Guest mutations

| Endpoint | Frontend usage | What changed | Status |
|---|---|---|---|
| `POST /api/v1/public/reservations` | Reservation wizard create | `{date,time(HH:MM),partySize,guestName,guestPhone,guestEmail?,areaSlug,occasion?,allergyNote?,policyAccepted}`; no client deposit/area label/slot label; response `code`, `depositRequiredCents`, `depositStatus`, `paymentPending` consumed; stub deposit confirmed via `POST /payments/:id/confirm-status` | frontend-fixed (Stripe.js remainder) |
| `POST /api/v1/public/reservations/:code/modify` | Wizard modify (was re-POST create with `modifyCode`) | `{phone,date,time,partySize,areaSlug,...}` | frontend-fixed |
| `POST /api/v1/public/reservations/:code/cancel` | Wizard cancel | `{phone}` guest proof (was `{code}`); `depositForfeitCents` consumed | frontend-fixed |
| `POST /api/v1/public/reservations/availability` | Wizard refetches on date/party/area; real slots/reasons/deposit/policy; demo labelled sample slots | Backend slots/areas/deposit | frontend-fixed |
| `POST /api/v1/public/waitlist` | Waitlist join | `{guestName,guestPhone,partySize,areaSlug?,smsConsent}`; requested date/time dropped (not DTO fields); real `code/position/estimatedWaitMinutes{max}` now displayed | frontend-fixed |
| `POST /api/v1/public/reservations/:code/lookup` | `/track` Reservation tab (Dec 18 follow-up #2) | `{phone}` in body, never query; code uppercased; status/date/time/area/party/deposit + `cancellation{freeCancellationUntil,freeCancellationNow,depositRefundableCents,depositForfeitCents}` consumed; footer "Find my reservation" + confirmation "Check this reservation later" links prefill code only (phone still required); demo resolves only labelled sample EO-RES-7318/(555) 010-2211, honest miss | frontend-fixed |
| `POST /api/v1/public/waitlist/:code/lookup` | `/track` Waitlist tab (Dec 18 follow-up #2) | `{phone}` in body, never query; code = entry id from join, case-sensitive (never uppercased); status/position/`estimatedWaitMinutes{min,max}`/hold/table consumed; waitlist confirmation links here with code prefill when backend issued one (demo join issues none, no link shown); demo resolves only labelled sample EO-WAIT-1001/(555) 010-2211, honest miss | frontend-fixed |
| `POST /api/v1/public/waitlist/:code/leave` | Waitlist leave | Code + `{phone}` (was phone-only `/waitlist/leave`) | frontend-fixed |
| `POST /api/v1/public/orders` | Checkout | `{type:PICKUP\|DELIVERY,guestName,guestPhone,guestEmail?,deliveryAddress{line1,city,postalCode},items[{menuItemId,quantity,note?}],promoCode?,giftCardCode?,tipCents,paymentMethod:CARD\|PAY_AT_PICKUP}`; no client prices/totals; response `code/prepMinutes/totalCents/loyaltyPointsEarned` consumed; stub card confirmed via confirm-status | frontend-fixed (Stripe.js + points remainders) |
| `POST /api/v1/public/orders/quote`, `POST /public/promotions/validate` | Server quote drives preview (promo/gift/points/tax/fees), promo validate on apply, redeem-quote for points; client maths demo-only | Server quote is pricing truth | frontend-fixed |
| `POST /api/v1/public/gift-card-orders` | Gift wizard | `{amountCents,quantity,deliveryMethod:EMAIL_NOW\|EMAIL_SCHEDULED\|PRINT_AT_HOME,scheduledAt(ISO),recipientName?,recipientEmail?,senderName,buyerEmail,message?,occasion?}`; sample `designId` omitted (optional, ids don't correspond); no client total | frontend-fixed |
| `POST /api/v1/public/gift-card-orders/:paymentId/confirm-stub` | Gift wizard stub completion | Issued codes surfaced if returned, else order reference; real Stripe issuance needs Stripe.js | partially-fixed |
| `POST /api/v1/public/gift-cards/balance` | Balance check | `{code}`; response `balanceCents/history[{type,amountCents,createdAt}]`; unknown code is a real 404 shown verbatim (demo sample card still works in demo mode) | frontend-fixed |
| `POST /api/v1/public/gift-cards/corporate-enquiries` | Corporate form | `{companyName,contactName,contactEmail,quantity,amountPerCardCents,message}`; response `reference` | frontend-fixed |
| `POST /api/v1/public/events/:id/bookings` | Event booking + waitlist | `{tierId?(backend tiers only),guestName,guestEmail,guestPhone,quantity,dietaryNote?,joinWaitlist?}`; sample tiers replaced by backend tiers when present; stub confirm via `bookings/:id/confirm-stub`; waitlist gained the required phone field | frontend-fixed |
| `POST /api/v1/public/enquiries` | Private dining (`type:PRIVATE_DINING`), catering (`CATERING`), press (`MEDIA_PRESS`, via shared-helper translation — press file untouched) | Unified DTO `{type,guestName,guestEmail,guestPhone?,eventDate?,guests?,occasion?,budgetRange?,suiteId?,dietaryNote?,companyName?,message?}`; response `reference`; sample set-menu/package/add-on ids travel in `message`, not as foreign keys | frontend-fixed (sample-id remainder) |
| `POST /api/v1/public/contact` | Visit contact form | `{name,email,phone?,topic:enum,subject,message}`; consent/replyChannel not sent (reply preference in subject) | frontend-fixed |
| `POST /api/v1/public/newsletter` | Newsletter form | `{email,consent:true,source}` — consent now sent; backend is double opt-in, UI copy still says "You're on the list" | partially-fixed |
| `POST /api/v1/public/careers/applications` | Careers form | `{fullName,email,phone,experienceText,coverNote,consent:true}`; consent checkbox added (backend requires it); sample role id travels as role title in cover note; resume upload not wired | frontend-fixed |
| `GET /api/v1/public/careers` | Roles list + resume-upload wired; real roleId on apply; demo sample labelled | Backend open roles | frontend-fixed |
| `POST /loyalty/join` (frontend-invented) | Loyalty join form | **Backend has no passwordless join** — loyalty attaches to a registered, verified account. Demo keeps labelled sample flow; configured mode surfaces that honestly instead of faking a join | backend-missing |

## Theme / content / press (push #2: wired)

- Theme: `GET /public/theme` applied on public load (preset keys mapped
  charcoal-gold→ember-oak, deep-green-gold/forest-brass→forest,
  navy-copper→midnight, burgundy-cream→burgundy, slate-amber→mono;
  custom colours light-mode tokens). Write: settings preset save
  `POST /admin/theme/preset/:key`, custom/unmapped (terracotta/mono)
  `PUT /admin/theme` full 7-colour + Playfair/Inter body, failed save
  reverts. Per-device light/dark/system mode remains localStorage
  (backend-missing, below). Dashboard chrome does not sync site theme.
- Content: admin content-blocks/faq/gallery/team/timeline/suppliers/
  press/newsletter/contact-messages CRUD wired in Dashboard Content;
  press/privacy/terms slots persist via content-blocks
  `PRESS/press-slots`, `PRIVACY/legal`, `TERMS/legal` (`data` JSON +
  legal body mirror). Public press/legal/faq/story pages read backend
  (`/public/press`, `/public/content/:key`, `/public/faq`,
  `/public/story`); backend wins over local slots when configured,
  seed "Sample … replace before launch" blocks render as placeholder.
- Press enquiry form has try/catch/finally, exact error toast + field
  mapping, sends `MEDIA_PRESS` directly.
- Reports: dashboard reports read `/admin/reports/*`, exports via
  `/admin/exports` (+download); PDF route forwards Bearer in configured
  mode and builds unlabelled real PDF, demo keeps labelled sample PDF.

## Not wired (remaining after push #2 — no UI surface or backend gap)

Wired in push #2: whole dashboard/admin surface the UI offers (summary/
checklist/notifications, reservations, orders, enquiries, reviews,
menu-management, customers, staff/roles/permissions, content CRUD,
finance payments/refunds/gift/loyalty/promotions, operations config/
waitlist/media/audit, reports/exports, settings + theme), account
reservations/orders/loyalty/preferences/delete, staff accept-invite +
newsletter confirm/unsubscribe pages, careers list + resume upload,
public content/theme/restaurant/press/faq/story reads, availability
slots, order quote + promo validate + redeem-quote, idempotency per
intent, checkout zod lazy, skeletons + prefetch policy.

Wired Dec 18 follow-up: `PATCH /auth/me` + change-password (account
Preferences tab Profile/Change-password panels) and guest order
tracking (`POST /public/orders/{code}/track {phone}` — phone in body,
never query; new `/track` page, footer + checkout-confirmation links,
demo resolves only labelled sample EO-ORD-4102/(555) 010-2211).
Wired Dec 18 follow-up #2: reservation + waitlist guest lookup
(`POST /public/reservations/{code}/lookup {phone}`,
`POST /public/waitlist/{code}/lookup {phone}` — both exist in backend,
phone in body never query, waitlist code case-sensitive) as
Reservation/Waitlist tabs on `/track` (`?type=reservation|waitlist&
code=` prefill, phone still required, noindex + robots disallow
unchanged); footer + confirmation-screen links; demo labelled
samples EO-RES-7318 / EO-WAIT-1001 with (555) 010-2211 only.

Still not wired, honestly: reservation notes /
enquiry assign / order+customer detail surfaces beyond existing UI,
gift issue/adjust/disable/designs + loyalty adjust/config-edit (finance
UI read-only there), events admin + waitlist admin actions on operations
(no controls), sessions list (**no backend endpoint**), newsletter
server CSV export (file response; UI exports real list client-side),
HOME content block slot on home page (fetcher ready, no slot in design),
catering packages sample (`GET /public/catering` unused). Lists now
load-more beyond the first 100 (see Lists/pagination above for the
converted set and the honestly-capped remainder). Stripe.js real
confirmation remains (below).

## Backend-missing (UI needs, backend has no endpoint)

1. Passwordless loyalty join (`POST /loyalty/join` was invented).
2. 6-digit email verification code (backend is link-token only).
3. Per-device theme `mode` persistence (backend theme is site-wide).
4. `ContentSlots`-shaped press/privacy/terms document endpoint.
5. "Credits cover the total" payment method (backend: `CARD|PAY_AT_PICKUP`
   only; frontend sends `PAY_AT_PICKUP` when no card is needed).
6. Gift-card design correspondence for UI ids `hearth/bar/oak-room`
   (backend designs are separate records; `designId` omitted).

## Mismatch register (58 grouped)

Status: F = frontend-fixed (37), P = partially-fixed (10), R = remaining (11).

Global: 1 `/api/v1` prefix missing everywhere (F) · 2 success envelope
not unwrapped (F) · 3 error envelope/`details` shape (F) · 4 all-errors
sample masking, wrong password signs in (F) · 5 cookie auth assumed vs
Bearer JWT (F) · 6 dollars vs integer cents (F) · 7 bare-array lists vs
`{items,meta}` pagination (F) · 8 unknown/extra fields sent to strict
DTOs (F) · 9 no idempotency keys (P: per-call, not per-intent) ·
10 base-URL default made demo indistinguishable from configured (F) ·
11 `credentials:"include"` + cache-bypass risk (F) · 12 blanket 401
message rewrite (F).

Auth: 13 register `name/consent` vs `firstName/lastName` strict DTO (F) ·
14 verify-email code vs link token (P: token wired, copy remains) ·
15 resend path/body/auth (F) · 16 no token storage/refresh/logout/me (F) ·
17 loyalty-points copy vs backend rules (100 on verification) (R).

Menu: 18 invented categories/dishes endpoints vs menu tree (F) ·
19 dish fields/enums/`costPrice` exposure (F) · 20 silent browser
sample swap (F).

Reservations/waitlist: 21 create fields (area label, slot label,
`reservationDate`, `depositAmount`, `policyAccept`) (F) · 22 modify via
create+`modifyCode` vs modify endpoint+phone (F) · 23 cancel `{code}`
vs code+phone (F) · 24 availability endpoint not called, pseudo slots
(F push#2) · 25 deposit card collected, never chargeable (P: stub confirm;
Stripe.js missing) · 26 waitlist `area/requestedDate/Time` (F) ·
27 waitlist leave phone-only (F) · 28 real position/wait ignored (F).

Orders/gift/loyalty: 29 order shape/enums/cents/address/items (F) ·
30 guest points redemption (P: signed-in only; preview still sample) ·
31 payment method/credits/Stripe (P) · 32 ETA/total/points response
fields (F) · 33 gift purchase path/fields/enum/`scheduledAt`/total (F) ·
34 gift codes expected before payment issuance (P) · 35 balance shape
+ `found:false` vs 404 (F) · 36 corporate fields/`reference` (F) ·
37 loyalty join endpoint invented (R: backend-missing).

Events/enquiries/careers: 38 event list shape/tiers (F) · 39 booking
fields/sample tier/client total (F) · 40 event waitlist endpoint +
missing phone (F) · 41 suites shape (F) · 42 per-type enquiry paths vs
unified `/enquiries` + estimate total (F) · 43 sample set-menu/package/
add-on/role/design ids as foreign keys (P: message-carried/omitted) ·
44 careers fields + missing consent (F) · 45 careers list sample vs
`GET /public/careers` (F push#2).

Content/contact: 46 reviews shape/status/source (F) · 47 gallery shape/
category enum (F) · 48 restaurant profile shape + unused helper (P) ·
49 theme POST/`ThemeChoice` vs PUT full theme + preset keys (F push#2;
per-device mode R) · 50 content-slots vs content keys/admin CRUD (F push#2 via
content-blocks data JSON; document endpoint still backend-missing) · 51 contact topic/consent/replyChannel (F) · 52 press
endpoint/shape (F push#2) · 53 newsletter consent
not sent + double-opt-in copy (F push#2).

Surfaces: 54 account/dashboard sample vs `/account/*` + `/admin/*` (F push#2
for UI-offered surfaces; remainders above) ·
55 reports PDF internal vs admin reports/exports (F push#2) ·
56 staff-invite + newsletter confirm/unsubscribe pages missing (F push#2) ·
57 quote/promo/gift validation endpoints not called (F push#2) · 58 guest
tracking/lookup endpoints not called (F Dec 18 follow-ups: order track
+ reservation/waitlist lookup all wired via `/track` tabs).

## Coordinator decisions needed

1. **Token storage**: `sessionStorage` chosen (backend has no cookie
   option). Confirm, or move refresh token to a BFF/httpOnly cookie
   route handler later.
2. **Stripe.js**: real card payment (orders, deposits, gift, events)
   needs Stripe Elements + publishable key from `GET /public/restaurant`
   (`stripePublishableKey/paymentsEnabled/paymentsStub` tri-state).
   Stub mode is wired end-to-end; real mode currently creates the
   intent/order but cannot confirm in-browser.
3. **Demo vs configured default**: demo is now env-empty. Any
   deployment setting `NEXT_PUBLIC_API_BASE_URL` must run the backend
   and allowlist the origin in `CORS_ORIGINS`, or pages/forms will
   surface real errors (by design).
4. **Copy fixes** (no-redesign boundary): verify-email "6-digit code",
   newsletter double opt-in, loyalty points rules, gift "Paid (demo)"
   badge on real orders.
5. **Worker-owned remainders**: theme wiring, content slots, press/
   theme error handling, reports PDF → admin reports, dashboard/
   account data wiring, availability-driven slots, invite/confirm pages.
6. **Idempotency per intent**: hold one key per checkout/booking
   attempt across manual retries.

## Verification (this reconciliation)

- `npm run typecheck` — clean (whole project).
- `npm test` — 63/63 passed (47 existing + 16 new in
  `tests/api-reconciliation.test.ts`: demo fallback without fetching,
  wrong-password throws `INVALID_CREDENTIALS`, network failure throws,
  envelope unwrap, field-error mapping, mapper cents/enums).
- ESLint on changed files — clean after one unused-import fix.
- Production build intentionally not run (coordinator final verify).
- No backend files edited; backend code not executed.

## Push #3 update (2026-12-18 21:18–21:35 Dhaka)

- **Live backend e2e DONE** (biggest blocker closed): real backend
  (apps/api, scratch copy, embedded PostgreSQL, migrate 7/7 + seed)
  booted; health/menu/restaurant/theme/content, register/login/me/
  refresh (wrong password 401), guest reservation+lookup, scheduled
  guest order+track, waitlist join+lookup, gift order+confirm-stub,
  newsletter double opt-in, owner dashboard read + reservation note +
  status mutation, account/loyalty reads, CORS + ETag — all PASS live.
  Frontend prod build against it: 10 routes 200, /menu SSR real dish.
  One live bug found+fixed: gift confirm-stub `issued.giftCardCodes`
  shape. Evidence: `../e2e-scratch/logs/RESULTS.md`. Unverified: gift
  balance with real redemption secret (email-delivered by design),
  browser-interaction level (API+SSR verified).
- **Stripe.js/Elements implemented, env-gated**: key from
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` or backend
  `stripePublishableKey` (backend wins; stub overrides key). Real
  key+clientSecret ⇒ Elements card + confirmCardPayment →
  confirm-status → status poll until PAID; decline/processing honest,
  retry same order. No key ⇒ stub/call-to-pay unchanged, labelled.
  Needs owner's Stripe test keys + webhook for live verification.
- **Backend-missing adaptations final**: loyalty join routes to
  register/verify (or /account); verify-email link-token only,
  signed-out resend honest blocker; press/legal read content-blocks
  `data` document (admin content now reaches public pages); theme
  mode per-device hardened (validation, OS-change, cross-tab);
  credits-cover-total zero-total sends CARD ⇒ backend PAID (pickup+
  delivery), re-price above zero honest not-paid; gift designs from
  `GET /public/gift-cards/catalog` with real designId; sessions list
  honest unavailable + sign-out-this-device via logout.
- **Lists pagination**: 33 lists load-more (`?page&limit=100`,
  dedupe-append, error keeps rows, demo unaffected); bounded/curated
  lists keep TruncationNote honestly.
- Remaining true external needs: Stripe test keys+webhook (owner),
  press/privacy/terms copy (owner), real-device check, optional
  backend endpoints (passwordless loyalty, 6-digit code, sessions
  list/revoke-other, per-user theme field, typed content-slots).
