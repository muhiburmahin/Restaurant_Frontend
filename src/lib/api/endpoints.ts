/**
 * Backend (NestJS) endpoint paths — single source, no scattered strings.
 * Reconciled 2026-12-18 against apps/api controllers + docs/api/openapi.json:
 * every feature route lives under /api/v1 (health probes aside, unused here).
 */
const enc = encodeURIComponent;

export const ENDPOINTS = {
  // Auth & session (Bearer JWT, no cookies)
  authLogin: "/api/v1/auth/login",
  authRegister: "/api/v1/auth/register",
  authRefresh: "/api/v1/auth/refresh",
  authLogout: "/api/v1/auth/logout",
  authForgotPassword: "/api/v1/auth/forgot-password",
  authResetPassword: "/api/v1/auth/reset-password",
  authVerifyEmail: "/api/v1/auth/verify-email",
  authResendVerification: "/api/v1/auth/resend-verification",
  authMe: "/api/v1/auth/me",
  // Public reads
  restaurant: "/api/v1/public/restaurant",
  menu: "/api/v1/public/menu",
  dish: (slug: string) => `/api/v1/public/menu/items/${enc(slug)}`,
  reviews: "/api/v1/public/reviews",
  privateDining: "/api/v1/public/private-dining",
  catering: "/api/v1/public/catering",
  gallery: "/api/v1/public/gallery",
  events: "/api/v1/public/events",
  theme: "/api/v1/public/theme",
  content: (key: string) => `/api/v1/public/content/${enc(key)}`,
  giftCatalog: "/api/v1/public/gift-cards/catalog",
  loyaltyRules: "/api/v1/public/loyalty/rules",
  careers: "/api/v1/public/careers",
  // Guest mutations
  reservations: "/api/v1/public/reservations",
  reservationAvailability: "/api/v1/public/reservations/availability",
  reservationCancel: (code: string) =>
    `/api/v1/public/reservations/${enc(code)}/cancel`,
  reservationModify: (code: string) =>
    `/api/v1/public/reservations/${enc(code)}/modify`,
  waitlist: "/api/v1/public/waitlist",
  waitlistLeave: (code: string) => `/api/v1/public/waitlist/${enc(code)}/leave`,
  orders: "/api/v1/public/orders",
  orderQuote: "/api/v1/public/orders/quote",
  giftCardOrders: "/api/v1/public/gift-card-orders",
  giftCardConfirmStub: (paymentId: string) =>
    `/api/v1/public/gift-card-orders/${enc(paymentId)}/confirm-stub`,
  giftBalance: "/api/v1/public/gift-cards/balance",
  giftCorporateEnquiries: "/api/v1/public/gift-cards/corporate-enquiries",
  eventBookings: (id: string) => `/api/v1/public/events/${enc(id)}/bookings`,
  eventBookingConfirmStub: (bookingId: string) =>
    `/api/v1/public/events/bookings/${enc(bookingId)}/confirm-stub`,
  enquiries: "/api/v1/public/enquiries",
  careersApplications: "/api/v1/public/careers/applications",
  contact: "/api/v1/public/contact",
  newsletter: "/api/v1/public/newsletter",
  paymentConfirmStatus: (id: string) =>
    `/api/v1/payments/${enc(id)}/confirm-status`,
  paymentStatus: (id: string) => `/api/v1/payments/${enc(id)}/status`,
  // Admin (permission-gated; theme write is PUT, not POST)
  adminTheme: "/api/v1/admin/theme",
  adminThemePreset: (key: string) => `/api/v1/admin/theme/preset/${enc(key)}`,
  /**
   * @deprecated Legacy name used by settings/theme-grading.tsx (owned by
   * a parallel worker). Backend theme write is PUT /admin/theme with a
   * full colour/font body — POSTing the ThemeChoice here will surface
   * a real error when a backend is configured. See docs/api-contract.md.
   */
  siteSettingsTheme: "/api/v1/admin/theme",
} as const;

/**
 * Paths where the backend honours Idempotency-Key (docs/api/README.md).
 * The client mints one key per call; see docs/api-contract.md for the
 * per-intent retry caveat.
 */
export const IDEMPOTENT_PATH_PATTERNS: RegExp[] = [
  /^\/api\/v1\/public\/orders$/,
  /^\/api\/v1\/public\/reservations$/,
  /^\/api\/v1\/public\/gift-card-orders$/,
  /^\/api\/v1\/public\/enquiries$/,
  /^\/api\/v1\/public\/events\/[^/]+\/bookings$/,
  /^\/api\/v1\/public\/careers\/applications$/,
];

export function isIdempotentPath(path: string): boolean {
  return IDEMPOTENT_PATH_PATTERNS.some((re) => re.test(path));
}
