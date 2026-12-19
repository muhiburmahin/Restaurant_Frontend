import { apiRequest, type ApiResult } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import type { Dish } from "@/lib/types";
import { isRecord } from "@/lib/guards";
import { lookup } from "@/features/operations/api";
import { formatWallTimeLabel } from "@/lib/format";

/**
 * Account + emailed-token wiring (push #2), reconciled against the
 * NestJS backend source (apps/api, read-only):
 *
 * - GET    /api/v1/account/reservations?scope=all&limit=100 (+ /{id},
 *          POST /{id}/modify, POST /{id}/cancel {reason?})
 * - GET    /api/v1/account/orders?scope=all&limit=100 (+ /{id},
 *          POST /{id}/cancel {reason?}, POST /{id}/reorder)
 * - GET    /api/v1/account/loyalty, /loyalty/transactions,
 *          POST /account/loyalty/redeem-quote {points} (quote only)
 * - GET/PATCH /api/v1/account/preferences
 *          {dietaryTags?, allergenNotes?, seatingPreference?,
 *           birthday?, anniversary?, consentSms?, consentEmail?,
 *           consentSmsTransactional?, consentEmailTransactional?}
 * - PATCH  /api/v1/auth/me {firstName?, lastName?, phone?}
 *          POST /api/v1/auth/change-password {currentPassword,
 *          newPassword} (revokes ALL sessions — sign in again after)
 * - DELETE /api/v1/auth/me {password} (anonymizes, revokes sessions)
 * - POST   /api/v1/public/orders/{code}/track {phone} (guest lookup;
 *          phone in body, never the query string)
 * - POST   /api/v1/public/reservations/{code}/lookup {phone}
 *          POST /api/v1/public/waitlist/{code}/lookup {phone}
 *          (same guest code+phone pattern; waitlist code is the
 *          entry id returned at join, case-sensitive)
 * - POST   /api/v1/public/staff-invites/validate {token}
 *          POST /api/v1/public/staff-invites/accept
 *          {token, password, firstName?, lastName?}
 * - POST   /api/v1/public/newsletter/confirm|unsubscribe {token}
 *          (the backend GET variants MUTATE on load, so the pages
 *          only POST after an explicit button click — email scanners
 *          prefetch links and must not confirm/unsubscribe anyone)
 *
 * Demo mode (no backend configured): labelled sample fallback, no
 * fetch. Configured: real data, real errors — never fake success.
 * Paths live here because src/lib/api is shared/out of scope for
 * this push; coordinator may fold them into ENDPOINTS later.
 */

const enc = encodeURIComponent;

export const ACCOUNT_ENDPOINTS = {
  reservations: "/api/v1/account/reservations?scope=all&limit=100",
  reservation: (id: string) => `/api/v1/account/reservations/${enc(id)}`,
  reservationModify: (id: string) => `/api/v1/account/reservations/${enc(id)}/modify`,
  reservationCancel: (id: string) => `/api/v1/account/reservations/${enc(id)}/cancel`,
  orders: "/api/v1/account/orders?scope=all&limit=100",
  order: (id: string) => `/api/v1/account/orders/${enc(id)}`,
  orderCancel: (id: string) => `/api/v1/account/orders/${enc(id)}/cancel`,
  orderReorder: (id: string) => `/api/v1/account/orders/${enc(id)}/reorder`,
  loyalty: "/api/v1/account/loyalty",
  loyaltyTransactions: "/api/v1/account/loyalty/transactions?limit=100",
  loyaltyRedeemQuote: "/api/v1/account/loyalty/redeem-quote",
  preferences: "/api/v1/account/preferences",
  authMe: "/api/v1/auth/me",
  changePassword: "/api/v1/auth/change-password",
  orderTrack: (code: string) => `/api/v1/public/orders/${enc(code)}/track`,
  reservationLookup: (code: string) =>
    `/api/v1/public/reservations/${enc(code)}/lookup`,
  waitlistLookup: (code: string) =>
    `/api/v1/public/waitlist/${enc(code)}/lookup`,
  giftBalance: "/api/v1/public/gift-cards/balance",
  staffInviteValidate: "/api/v1/public/staff-invites/validate",
  staffInviteAccept: "/api/v1/public/staff-invites/accept",
  newsletterConfirm: "/api/v1/public/newsletter/confirm",
  newsletterUnsubscribe: "/api/v1/public/newsletter/unsubscribe",
} as const;

/* ------------------------------ view types ----------------------------- */

export interface BookingView {
  id: string; code: string; date: string;
  /** 24h HH:MM as the backend stores it. */
  time24: string; timeLabel: string;
  partySize: number; area: string; areaSlug: string | null;
  occasion?: string;
  status: string; statusRaw: string;
  canModify: boolean; canCancel: boolean;
  /** Backend deposit; null in demo (page computes the sample maths). */
  depositCents: number | null; depositStatus: string | null;
  hoursUntil: number;
}

export interface OrderView {
  id: string; code: string; date: string; type: string;
  status: string; statusRaw: string; total: number;
  items: { menuItemId: string | null; name: string; qty: number }[];
  canCancel: boolean; canReorder: boolean;
}

export interface LoyaltyView {
  points: number; lifetimePoints: number; tier: string;
  nextTier: { name: string; pointsToGo: number } | null;
  redeemableValueCents: number; pointsToNextReward: number;
  redeemPoints: number; redeemValueCents: number; earnPointsPerDollar: number;
}

export interface LedgerRow {
  id: string; date: string; label: string; points: number; balanceAfter: number;
}

export interface PreferencesView {
  consentSms: boolean; consentEmail: boolean;
  allergenNotes: string;
  visitCount: number; lifetimeSpendCents: number;
}

export interface RedeemQuote {
  points: number; valueCents: number; balanceAfter: number; note: string;
}

export interface ModifyResult {
  booking: BookingView;
  additionalDepositDueCents: number; depositRefundCents: number;
  paymentPending: boolean;
}

export interface CancelBookingResult {
  booking: BookingView; depositRefundCents: number;
  depositForfeitCents: number; depositRefundPending: boolean;
  freeCancellation: boolean; message: string;
}

export interface ReorderLine {
  menuItemId: string | null; name: string; quantity: number;
  modifierOptionIds: string[]; note: string | null;
  currentBasePriceCents: number | null;
  available: boolean; unavailableReason: string | null;
}

/* --------------------------- pure helpers ------------------------------ */

/** Backend enum codes this module labels (status/type/tier/role). */
type BackendLabelCode =
  | "PENDING" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "NO_SHOW"
  | "NEW" | "ACCEPTED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY"
  | "DELIVERED" | "COLLECTED" | "PICKUP" | "DELIVERY"
  | "MEMBER" | "REGULAR" | "VIP"
  | "HOST" | "SERVER" | "CHEF" | "MANAGER" | "OWNER" | "ADMIN"
  | "BARTENDER" | "CUSTOMER";
const STATUS_LABELS: Record<BackendLabelCode, string> = {
  PENDING: "Pending", CONFIRMED: "Confirmed", SEATED: "Seated",
  COMPLETED: "Completed", CANCELLED: "Cancelled", NO_SHOW: "No-show",
  NEW: "New", ACCEPTED: "Accepted", PREPARING: "Preparing",
  READY: "Ready", OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered", COLLECTED: "Collected",
  PICKUP: "Pickup", DELIVERY: "Delivery",
  MEMBER: "Member", REGULAR: "Regular", VIP: "VIP",
  HOST: "Host", SERVER: "Server", CHEF: "Chef", MANAGER: "Manager",
  OWNER: "Owner", ADMIN: "Admin", BARTENDER: "Bartender",
  CUSTOMER: "Customer",
};

export function statusLabel(raw: string): string {
  return lookup(STATUS_LABELS, raw) ??
    raw.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** "19:30" -> "7:30 PM"; anything else passes through unchanged. */
export function timeLabel(time24: string): string {
  return formatWallTimeLabel(time24);
}

/** "7:30 PM" -> "19:30"; 24h input passes through; else null. */
export function labelTo24h(label: string): string | null {
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(label)) return label;
  const m = /^(\d{1,2}):([0-5]\d)\s*(AM|PM)$/i.exec(label.trim());
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/pm/i.test(m[3])) h += 12;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (isRecord(v) ? v : {});
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const bool = (v: unknown): boolean => v === true;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const itemsOf = (v: unknown): unknown[] => arr(obj(v).items);
/** Backend list total (meta.total), falling back to the shown count. */
export const listTotalOf = (v: unknown, shown: number): number => {
  const total = obj(obj(v).meta).total;
  return typeof total === "number" && Number.isFinite(total) ? total : shown;
};
/** Array result carrying the backend total for truncation notes. */
export interface PagedResult<T> extends ApiResult<T[]> { total: number }

/* ------------------------------ mappers -------------------------------- */

export function mapReservation(raw: unknown, now: Date = new Date()): BookingView {
  const r = obj(raw);
  const area = obj(r.area);
  const startsAt = str(r.startsAt);
  const hoursUntil = startsAt
    ? Math.round((new Date(startsAt).getTime() - now.getTime()) / 3_600_000)
    : 0;
  const time24 = str(r.time);
  return {
    id: str(r.id), code: str(r.code), date: str(r.date),
    time24, timeLabel: timeLabel(time24),
    partySize: num(r.partySize),
    area: str(area.name, "Dining Room"),
    areaSlug: typeof area.slug === "string" ? area.slug : null,
    occasion: typeof r.occasion === "string" && r.occasion ? r.occasion : undefined,
    status: statusLabel(str(r.status)), statusRaw: str(r.status),
    canModify: bool(r.canModify), canCancel: bool(r.canCancel),
    depositCents: typeof r.depositRequiredCents === "number" ? r.depositRequiredCents : null,
    depositStatus: typeof r.depositStatus === "string" ? r.depositStatus : null,
    hoursUntil,
  };
}

export function mapReservations(raw: unknown, now?: Date): BookingView[] {
  return itemsOf(raw)
    .map((r) => mapReservation(r, now))
    .sort((a, b) => `${a.date}T${a.time24}`.localeCompare(`${b.date}T${b.time24}`));
}

export function mapOrder(raw: unknown): OrderView {
  const r = obj(raw);
  return {
    id: str(r.id), code: str(r.code),
    date: str(r.placedAt).slice(0, 10),
    type: statusLabel(str(r.type)),
    status: statusLabel(str(r.status)), statusRaw: str(r.status),
    total: num(r.totalCents) / 100,
    items: arr(r.items).map((i) => {
      const item = obj(i);
      return {
        menuItemId: typeof item.menuItemId === "string" ? item.menuItemId : null,
        name: str(item.name), qty: num(item.quantity, 1),
      };
    }),
    canCancel: bool(r.canCancel), canReorder: bool(r.canReorder),
  };
}

export function mapOrders(raw: unknown): OrderView[] {
  return itemsOf(raw).map(mapOrder);
}

export function mapLoyalty(raw: unknown): LoyaltyView {
  const r = obj(raw);
  const rules = obj(r.rules);
  const next = obj(r.nextTier);
  return {
    points: num(r.pointsBalance),
    lifetimePoints: num(r.lifetimePoints),
    tier: statusLabel(str(r.tier, "MEMBER")),
    nextTier: typeof next.name === "string"
      ? { name: statusLabel(next.name), pointsToGo: num(next.pointsToGo) }
      : null,
    redeemableValueCents: num(r.redeemableValueCents),
    pointsToNextReward: num(r.pointsToNextReward),
    redeemPoints: num(rules.redeemPoints, 500),
    redeemValueCents: num(rules.redeemValueCents, 2500),
    earnPointsPerDollar: num(rules.earnPointsPerDollar, 1),
  };
}

type BackendLoyaltyTxnType =
  | "WELCOME" | "EARN_ORDER" | "EARN_RESERVATION" | "EARN_EVENT"
  | "REDEEM" | "BIRTHDAY" | "ADMIN_ADJUST" | "EXPIRE";
const TXN_LABELS: Record<BackendLoyaltyTxnType, string> = {
  WELCOME: "Welcome points", EARN_ORDER: "Order points",
  EARN_RESERVATION: "Booking points", EARN_EVENT: "Event points",
  REDEEM: "Points redeemed", BIRTHDAY: "Birthday points",
  ADMIN_ADJUST: "Adjustment by the restaurant", EXPIRE: "Points expired",
};

/** Backend returns newest first; the ledger UI reads chronologically. */
export function mapTransactions(raw: unknown): LedgerRow[] {
  return itemsOf(raw)
    .map((t) => {
      const r = obj(t);
      const reason = typeof r.reason === "string" && r.reason ? r.reason : null;
      return {
        id: str(r.id), date: str(r.createdAt).slice(0, 10),
        label: reason ?? lookup(TXN_LABELS, str(r.type)) ?? statusLabel(str(r.type)),
        points: num(r.points), balanceAfter: num(r.balanceAfter),
      };
    })
    .reverse();
}

export function mapPreferences(raw: unknown): PreferencesView {
  const prefs = obj(obj(raw).preferences);
  return {
    consentSms: bool(prefs.consentSms),
    consentEmail: bool(prefs.consentEmail),
    allergenNotes: str(prefs.allergenNotes),
    visitCount: num(prefs.visitCount),
    lifetimeSpendCents: num(prefs.lifetimeSpendCents),
  };
}

export function mapReorderLines(raw: unknown): ReorderLine[] {
  return arr(obj(raw).items).map((l) => {
    const r = obj(l);
    return {
      menuItemId: typeof r.menuItemId === "string" ? r.menuItemId : null,
      name: str(r.name), quantity: num(r.quantity, 1),
      modifierOptionIds: arr(r.modifierOptionIds).filter(
        (x): x is string => typeof x === "string",
      ),
      note: typeof r.note === "string" && r.note ? r.note : null,
      currentBasePriceCents:
        typeof r.currentBasePriceCents === "number" ? r.currentBasePriceCents : null,
      available: bool(r.available),
      unavailableReason:
        typeof r.unavailableReason === "string" && r.unavailableReason
          ? r.unavailableReason : null,
    };
  });
}

/**
 * Cart-ready dish for an available reorder line. The cart has no
 * modifier support, so modifierOptionIds cannot ride along — the
 * caller must tell the guest when a line had modifiers.
 */
export function reorderDish(line: ReorderLine): Dish | null {
  if (!line.available || !line.menuItemId || line.currentBasePriceCents === null)
    return null;
  return {
    id: line.menuItemId, slug: "", name: line.name, description: "",
    price: line.currentBasePriceCents / 100,
    imageUrl: null, imageAlt: line.name, category: "",
    dietary: [], allergens: [], badges: [],
    isSoldOut: false, orderableFor: [],
  };
}

export function summarizeReorder(lines: readonly ReorderLine[]): {
  addable: ReorderLine[]; unavailable: ReorderLine[]; withModifiers: number;
} {
  const addable = lines.filter((l) => reorderDish(l) !== null);
  return {
    addable,
    unavailable: lines.filter((l) => reorderDish(l) === null),
    withModifiers: addable.filter((l) => l.modifierOptionIds.length > 0).length,
  };
}

/* ------------------------- payload builders ---------------------------- */

/** Account modify DTO: every field optional, unknown keys rejected. */
export function buildModifyPayload(input: {
  partySize: number; time24: string;
}): { partySize: number; time: string } {
  return { partySize: input.partySize, time: input.time24 };
}

/** Accept-invite DTO: names optional — omit blanks, never send "". */
export function buildAcceptInvitePayload(input: {
  token: string; password: string; firstName?: string; lastName?: string;
}): { token: string; password: string; firstName?: string; lastName?: string } {
  const payload: ReturnType<typeof buildAcceptInvitePayload> = {
    token: input.token.trim(), password: input.password,
  };
  const first = input.firstName?.trim();
  const last = input.lastName?.trim();
  if (first) payload.firstName = first;
  if (last) payload.lastName = last;
  return payload;
}

export type PreferencesPatch = Partial<{
  consentSms: boolean; consentEmail: boolean;
  consentSmsTransactional: boolean; consentEmailTransactional: boolean;
  allergenNotes: string;
}>;

/** Only changed fields travel (strict DTO; consent changes are audited). */
export function buildPreferencesPatch(
  current: PreferencesView & { emailReceipts: boolean },
  next: Partial<PreferencesView & { emailReceipts: boolean }>,
): PreferencesPatch {
  const patch: PreferencesPatch = {};
  if (next.consentSms !== undefined && next.consentSms !== current.consentSms)
    patch.consentSms = next.consentSms;
  if (next.consentEmail !== undefined && next.consentEmail !== current.consentEmail)
    patch.consentEmail = next.consentEmail;
  if (next.emailReceipts !== undefined && next.emailReceipts !== current.emailReceipts)
    patch.consentEmailTransactional = next.emailReceipts;
  if (next.allergenNotes !== undefined && next.allergenNotes !== current.allergenNotes)
    patch.allergenNotes = next.allergenNotes;
  return patch;
}

/* --------------------- emailed-token page logic ------------------------ */

export interface StaffInviteView {
  email: string; firstName: string; lastName: string | null;
  roles: string[]; expiresAt: string;
}

export function mapStaffInvite(raw: unknown): StaffInviteView {
  const r = obj(raw);
  return {
    email: str(r.email), firstName: str(r.firstName),
    lastName: typeof r.lastName === "string" ? r.lastName : null,
    roles: arr(r.roles).filter((x): x is string => typeof x === "string")
      .map(statusLabel),
    expiresAt: str(r.expiresAt),
  };
}

export type TokenErrorKind = "expired" | "invalid" | "other";

/** Backend: TOKEN_EXPIRED vs TOKEN_INVALID (both HTTP 400). */
export function classifyTokenError(error: unknown): TokenErrorKind {
  if (error instanceof ApiError) {
    if (error.code === "TOKEN_EXPIRED" || /expired/i.test(error.message))
      return "expired";
    if (error.code === "TOKEN_INVALID" || /invalid|already been used/i.test(error.message))
      return "invalid";
  }
  return "other";
}

export interface NewsletterResult {
  email: string; message: string; alreadySubscribed?: boolean;
}

export function mapNewsletterResult(raw: unknown, kind: "confirm" | "unsubscribe"): NewsletterResult {
  const r = obj(raw);
  return {
    email: str(r.email),
    message: str(r.message) ||
      (kind === "confirm" ? "Subscription confirmed." : "You have been unsubscribed."),
    alreadySubscribed: bool(r.alreadySubscribed),
  };
}

/* --------------------------- sample (demo) ----------------------------- */

export const SAMPLE_BOOKINGS: BookingView[] = [
  { id: "sample-res-1", code: "EO-RES-7318", date: "2026-12-18", time24: "19:00", timeLabel: "7:00 PM", partySize: 2, area: "Dining Room", areaSlug: "dining-room", occasion: "Anniversary", status: "Confirmed", statusRaw: "CONFIRMED", canModify: true, canCancel: true, depositCents: null, depositStatus: null, hoursUntil: 15 },
  { id: "sample-res-2", code: "EO-RES-7402", date: "2026-12-27", time24: "19:30", timeLabel: "7:30 PM", partySize: 6, area: "Chef's Counter", areaSlug: "chefs-counter", status: "Confirmed", statusRaw: "CONFIRMED", canModify: true, canCancel: true, depositCents: null, depositStatus: null, hoursUntil: 216 },
];

export const SAMPLE_ORDERS: OrderView[] = [
  { id: "sample-ord-1", code: "EO-ORD-4102", date: "2026-12-10", type: "Pickup", status: "Collected", statusRaw: "COLLECTED", total: 70.06, items: [{ menuItemId: "d1", name: "", qty: 1 }, { menuItemId: "d9", name: "", qty: 1 }], canCancel: false, canReorder: true },
  { id: "sample-ord-2", code: "EO-ORD-3988", date: "2026-12-02", type: "Delivery", status: "Delivered", statusRaw: "DELIVERED", total: 84.2, items: [{ menuItemId: "d5", name: "", qty: 1 }, { menuItemId: "d6", name: "", qty: 2 }], canCancel: false, canReorder: true },
  { id: "sample-ord-3", code: "EO-ORD-3901", date: "2026-11-21", type: "Pickup", status: "Collected", statusRaw: "COLLECTED", total: 30.49, items: [{ menuItemId: "d6", name: "", qty: 2 }], canCancel: false, canReorder: true },
];

export const SAMPLE_LEDGER: LedgerRow[] = [
  { id: "sample-txn-1", date: "2026-10-04", label: "Balance brought forward", points: 412, balanceAfter: 412 },
  { id: "sample-txn-2", date: "2026-11-21", label: "Order EO-ORD-3901 — Burnt Honey Tart ×2", points: 28, balanceAfter: 440 },
  { id: "sample-txn-3", date: "2026-12-02", label: "Order EO-ORD-3988 — Short Rib + Tart ×2", points: 67, balanceAfter: 507 },
  { id: "sample-txn-4", date: "2026-12-06", label: "Anniversary booking bonus", points: 120, balanceAfter: 627 },
  { id: "sample-txn-5", date: "2026-12-10", label: "Order EO-ORD-4102 — Ember Steak + Potatoes", points: 57, balanceAfter: 684 },
  { id: "sample-txn-6", date: "2026-12-14", label: "Hearth Bar visit — spritz round", points: 33, balanceAfter: 717 },
];

export const SAMPLE_LOYALTY: LoyaltyView = {
  points: 717, lifetimePoints: 717, tier: "Member",
  nextTier: { name: "Regular", pointsToGo: 283 },
  redeemableValueCents: 2500, pointsToNextReward: 283,
  redeemPoints: 500, redeemValueCents: 2500, earnPointsPerDollar: 1,
};

export const SAMPLE_PREFERENCES: PreferencesView = {
  consentSms: true, consentEmail: false,
  allergenNotes: "Shellfish — please flag to the kitchen.",
  visitCount: 9, lifetimeSpendCents: 124000,
};

export const SAMPLE_INVITE: StaffInviteView = {
  email: "host@example.com", firstName: "Alex", lastName: "Morgan",
  roles: ["Host"], expiresAt: "2026-12-21T12:00:00.000Z",
};

/* ------------------------------ API calls ------------------------------ */
/* Every call: demo => labelled sample fallback; configured => throws
   ApiError with the backend's exact message on any failure. */

export async function fetchReservations(page = 1): Promise<PagedResult<BookingView>> {
  const res = await apiRequest<unknown>(
    "GET", `${ACCOUNT_ENDPOINTS.reservations}${page > 1 ? `&page=${page}` : ""}`, undefined, null, { auth: true },
  );
  if (res.isSample) return { data: SAMPLE_BOOKINGS, isSample: true, total: SAMPLE_BOOKINGS.length };
  const data = mapReservations(res.data);
  return { data, isSample: false, total: listTotalOf(res.data, data.length) };
}

export async function fetchReservation(id: string): Promise<ApiResult<BookingView>> {
  const fallback = SAMPLE_BOOKINGS.find((b) => b.id === id) ?? SAMPLE_BOOKINGS[0];
  const res = await apiRequest<unknown>(
    "GET", ACCOUNT_ENDPOINTS.reservation(id), undefined, null, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReservation(res.data), isSample: false };
}

export async function modifyReservation(
  booking: BookingView, partySize: number, time24: string,
): Promise<ApiResult<ModifyResult>> {
  const demo: ModifyResult = {
    booking: { ...booking, partySize, time24, timeLabel: timeLabel(time24) },
    additionalDepositDueCents: 0, depositRefundCents: 0, paymentPending: false,
  };
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.reservationModify(booking.id),
    buildModifyPayload({ partySize, time24 }), null, { auth: true },
  );
  if (res.isSample) return { data: demo, isSample: true };
  const r = obj(res.data);
  return {
    data: {
      booking: mapReservation(res.data),
      additionalDepositDueCents: num(r.additionalDepositDueCents),
      depositRefundCents: num(r.depositRefundCents),
      paymentPending: bool(r.paymentPending),
    },
    isSample: false,
  };
}

export async function cancelReservation(
  booking: BookingView,
): Promise<ApiResult<CancelBookingResult>> {
  const demo: CancelBookingResult = {
    booking: { ...booking, status: "Cancelled", statusRaw: "CANCELLED", canModify: false, canCancel: false },
    depositRefundCents: 0, depositForfeitCents: 0,
    depositRefundPending: false, freeCancellation: true,
    message: "Reservation cancelled.",
  };
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.reservationCancel(booking.id), {}, null, { auth: true },
  );
  if (res.isSample) return { data: demo, isSample: true };
  const r = obj(res.data);
  return {
    data: {
      booking: { ...mapReservation(res.data), canModify: false, canCancel: false },
      depositRefundCents: num(r.depositRefundCents),
      depositForfeitCents: num(r.depositForfeitCents),
      depositRefundPending: bool(r.depositRefundPending),
      freeCancellation: bool(r.freeCancellation),
      message: str(r.message, "Reservation cancelled."),
    },
    isSample: false,
  };
}

export async function fetchOrders(page = 1): Promise<PagedResult<OrderView>> {
  const res = await apiRequest<unknown>(
    "GET", `${ACCOUNT_ENDPOINTS.orders}${page > 1 ? `&page=${page}` : ""}`, undefined, null, { auth: true },
  );
  if (res.isSample) return { data: SAMPLE_ORDERS, isSample: true, total: SAMPLE_ORDERS.length };
  const data = mapOrders(res.data);
  return { data, isSample: false, total: listTotalOf(res.data, data.length) };
}

export async function fetchOrder(id: string): Promise<ApiResult<OrderView>> {
  const fallback = SAMPLE_ORDERS.find((o) => o.id === id) ?? SAMPLE_ORDERS[0];
  const res = await apiRequest<unknown>(
    "GET", ACCOUNT_ENDPOINTS.order(id), undefined, null, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapOrder(res.data), isSample: false };
}

export async function cancelOrder(order: OrderView): Promise<ApiResult<OrderView>> {
  const demo = { ...order, status: "Cancelled", statusRaw: "CANCELLED", canCancel: false };
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.orderCancel(order.id), {}, null, { auth: true },
  );
  return res.isSample
    ? { data: demo, isSample: true }
    : { data: { ...mapOrder(res.data), canCancel: false }, isSample: false };
}

export async function reorderOrder(id: string): Promise<ApiResult<ReorderLine[]>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.orderReorder(id), undefined, null, { auth: true },
  );
  return res.isSample
    ? { data: [], isSample: true }
    : { data: mapReorderLines(res.data), isSample: false };
}

export async function fetchLoyalty(): Promise<ApiResult<LoyaltyView>> {
  const res = await apiRequest<unknown>(
    "GET", ACCOUNT_ENDPOINTS.loyalty, undefined, null, { auth: true },
  );
  return res.isSample
    ? { data: SAMPLE_LOYALTY, isSample: true }
    : { data: mapLoyalty(res.data), isSample: false };
}

export async function fetchLoyaltyTransactions(page = 1): Promise<PagedResult<LedgerRow>> {
  const res = await apiRequest<unknown>(
    "GET", `${ACCOUNT_ENDPOINTS.loyaltyTransactions}${page > 1 ? `&page=${page}` : ""}`, undefined, null, { auth: true },
  );
  if (res.isSample) return { data: SAMPLE_LEDGER, isSample: true, total: SAMPLE_LEDGER.length };
  const data = mapTransactions(res.data);
  return { data, isSample: false, total: listTotalOf(res.data, data.length) };
}

export async function redeemQuote(points: number): Promise<ApiResult<RedeemQuote>> {
  const demo: RedeemQuote = {
    points, valueCents: 2500,
    balanceAfter: SAMPLE_LOYALTY.points - points,
    note: "Points are applied at checkout; this quote does not spend them.",
  };
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.loyaltyRedeemQuote, { points }, null, { auth: true },
  );
  if (res.isSample) return { data: demo, isSample: true };
  const r = obj(res.data);
  return {
    data: {
      points: num(r.points), valueCents: num(r.valueCents),
      balanceAfter: num(r.balanceAfter), note: str(r.note),
    },
    isSample: false,
  };
}

export async function fetchPreferences(): Promise<ApiResult<PreferencesView>> {
  const res = await apiRequest<unknown>(
    "GET", ACCOUNT_ENDPOINTS.preferences, undefined, null, { auth: true },
  );
  return res.isSample
    ? { data: SAMPLE_PREFERENCES, isSample: true }
    : { data: mapPreferences(res.data), isSample: false };
}

export async function updatePreferences(
  patch: PreferencesPatch, current: PreferencesView,
): Promise<ApiResult<PreferencesView>> {
  const res = await apiRequest<unknown>(
    "PATCH", ACCOUNT_ENDPOINTS.preferences, patch, null, { auth: true },
  );
  if (res.isSample) {
    return {
      data: {
        ...current,
        ...(patch.consentSms !== undefined ? { consentSms: patch.consentSms } : {}),
        ...(patch.consentEmail !== undefined ? { consentEmail: patch.consentEmail } : {}),
        ...(patch.allergenNotes !== undefined ? { allergenNotes: patch.allergenNotes } : {}),
      },
      isSample: true,
    };
  }
  // PATCH returns {preferences} only — visit/spend stats carry over.
  const mapped = mapPreferences({ preferences: obj(res.data).preferences });
  return {
    data: { ...mapped, visitCount: current.visitCount, lifetimeSpendCents: current.lifetimeSpendCents },
    isSample: false,
  };
}

/** DELETE /auth/me — password confirmation; anonymizes server-side. */
export async function deleteAccount(password: string): Promise<ApiResult<{ message: string }>> {
  const res = await apiRequest<unknown>(
    "DELETE", ACCOUNT_ENDPOINTS.authMe, { password }, null, { auth: true },
  );
  return res.isSample
    ? { data: { message: "Demo account deleted." }, isSample: true }
    : { data: { message: str(obj(res.data).message, "Your account has been deleted.") }, isSample: false };
}

/* --------------------- profile + change password --------------------- */

export interface ProfileView {
  firstName: string; lastName: string; phone: string; email: string;
}

export type ProfilePatch = Partial<Pick<ProfileView, "firstName" | "lastName" | "phone">>;

/**
 * Only changed fields go in the PATCH (backend updateProfileSchema is
 * strict; phone cannot be cleared — an emptied phone is omitted, not
 * sent as ""). Phone is sent digits-only with optional leading +,
 * matching the backend PHONE_RE.
 */
export function buildProfilePatch(current: ProfileView, next: ProfileView): ProfilePatch {
  const patch: ProfilePatch = {};
  const firstName = next.firstName.trim();
  const lastName = next.lastName.trim();
  const phone = next.phone.replace(/[\s()-]/g, "");
  if (firstName !== current.firstName) patch.firstName = firstName;
  if (lastName !== current.lastName) patch.lastName = lastName;
  if (phone && phone !== current.phone.replace(/[\s()-]/g, "")) patch.phone = phone;
  return patch;
}

export function mapProfile(raw: unknown): ProfileView {
  const r = obj(raw);
  return {
    firstName: str(r.firstName),
    lastName: str(r.lastName),
    phone: str(r.phone),
    email: str(r.email),
  };
}

/** PATCH /auth/me — returns the updated PublicUserDto. */
export async function updateProfile(
  patch: ProfilePatch, current: ProfileView,
): Promise<ApiResult<ProfileView>> {
  const res = await apiRequest<unknown>(
    "PATCH", ACCOUNT_ENDPOINTS.authMe, patch, null, { auth: true },
  );
  return res.isSample
    ? { data: { ...current, ...patch }, isSample: true }
    : { data: mapProfile(res.data), isSample: false };
}

/**
 * POST /auth/change-password. The backend revokes every session on
 * success ("Password changed. Log in again on your devices."), so
 * the caller must clear the local session and send the guest to
 * /login. Wrong current password = 401 "Current password is
 * incorrect." (counts toward lockout) — surfaced verbatim.
 */
export async function changePassword(
  currentPassword: string, newPassword: string,
): Promise<ApiResult<{ message: string }>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.changePassword,
    { currentPassword, newPassword }, null, { auth: true },
  );
  return res.isSample
    ? { data: { message: "Demo password changed (sample — nothing was saved)." }, isSample: true }
    : { data: { message: str(obj(res.data).message, "Password changed. Log in again on your devices.") }, isSample: false };
}

/* ------------------------- guest order tracking ---------------------- */

export interface TrackedOrderView {
  code: string; type: string; status: string; statusRaw: string;
  paymentStatus: string; total: number; placedAt: string;
  promisedAt: string | null; pickupCode: string | null;
  items: { name: string; qty: number }[];
}

export function mapTrackedOrder(raw: unknown): TrackedOrderView {
  const r = obj(raw);
  return {
    code: str(r.code),
    type: statusLabel(str(r.type)),
    status: statusLabel(str(r.status)),
    statusRaw: str(r.status),
    paymentStatus: statusLabel(str(r.paymentStatus)),
    total: num(r.totalCents) / 100,
    placedAt: str(r.placedAt),
    promisedAt: typeof r.promisedAt === "string" ? r.promisedAt : null,
    pickupCode: typeof r.pickupCode === "string" && r.pickupCode ? r.pickupCode : null,
    items: arr(r.items).map((i) => {
      const item = obj(i);
      return { name: str(item.name, "Item"), qty: num(item.quantity, 1) };
    }),
  };
}

/** Demo sample the /track page can find (labelled sample in the UI). */
export const SAMPLE_TRACKED_ORDER: TrackedOrderView = {
  code: "EO-ORD-4102", type: "Pickup", status: "Ready", statusRaw: "READY",
  paymentStatus: "Paid", total: 70.06, placedAt: "2026-12-10T18:42:00.000Z",
  promisedAt: null, pickupCode: "4102",
  items: [
    { name: "Ember Steak", qty: 1 },
    { name: "Charred Potatoes", qty: 1 },
  ],
};
/** Sample guest phone digits for the demo lookup above. */
export const SAMPLE_TRACK_PHONE_DIGITS = "5550102211";

/**
 * POST /public/orders/{code}/track {phone}. Configured: real order
 * or the backend's exact error (unknown code / wrong phone). Demo:
 * only the labelled sample order + sample phone resolves; anything
 * else returns null so the UI says honestly that the demo has no
 * such order — never a fabricated status.
 */
export async function trackOrder(
  code: string, phone: string,
): Promise<ApiResult<TrackedOrderView | null>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.orderTrack(code.trim().toUpperCase()),
    { phone: phone.trim() }, null, { auth: false },
  );
  if (res.isSample) {
    const digits = phone.replace(/\D/g, "");
    const found =
      code.trim().toUpperCase() === SAMPLE_TRACKED_ORDER.code &&
      (digits === SAMPLE_TRACK_PHONE_DIGITS || digits === `1${SAMPLE_TRACK_PHONE_DIGITS}`);
    return { data: found ? SAMPLE_TRACKED_ORDER : null, isSample: true };
  }
  return { data: mapTrackedOrder(res.data), isSample: false };
}

/* ------------------- guest reservation / waitlist lookup -------------- */

export interface LookedUpReservationView {
  code: string; status: string; statusRaw: string;
  guestName: string; partySize: number;
  /** Local date YYYY-MM-DD + HH:MM slot, as the backend stores them. */
  date: string; timeLabel: string;
  area: string | null; occasion: string | null;
  depositRequiredCents: number; depositStatus: string;
  holdExpiresAt: string | null;
  cancellation: {
    freeCancellationUntil: string; freeCancellationNow: boolean;
    depositRefundableCents: number; depositForfeitCents: number;
  } | null;
}

export function mapLookedUpReservation(raw: unknown): LookedUpReservationView {
  const r = obj(raw);
  const area = obj(r.area);
  const c = obj(r.cancellation);
  return {
    code: str(r.code),
    status: statusLabel(str(r.status)), statusRaw: str(r.status),
    guestName: str(r.guestName), partySize: num(r.partySize),
    date: str(r.date), timeLabel: timeLabel(str(r.time)),
    area: typeof area.name === "string" && area.name ? area.name : null,
    occasion: typeof r.occasion === "string" && r.occasion ? r.occasion : null,
    depositRequiredCents: num(r.depositRequiredCents),
    depositStatus: statusLabel(str(r.depositStatus)),
    holdExpiresAt: typeof r.holdExpiresAt === "string" ? r.holdExpiresAt : null,
    cancellation: typeof c.freeCancellationUntil === "string" ? {
      freeCancellationUntil: c.freeCancellationUntil,
      freeCancellationNow: bool(c.freeCancellationNow),
      depositRefundableCents: num(c.depositRefundableCents),
      depositForfeitCents: num(c.depositForfeitCents),
    } : null,
  };
}

export interface LookedUpWaitlistView {
  code: string; status: string; statusRaw: string;
  guestName: string; partySize: number;
  area: string | null; preferredWindow: string | null;
  occasion: string | null;
  position: number | null;
  estimatedWaitMinutes: { min: number; max: number } | null;
  joinedAt: string; holdExpiresAt: string | null;
  tableLabel: string | null;
}

export function mapLookedUpWaitlist(raw: unknown): LookedUpWaitlistView {
  const r = obj(raw);
  const area = obj(r.area);
  const wait = obj(r.estimatedWaitMinutes);
  const table = obj(r.table);
  return {
    code: str(r.code, str(r.id)),
    status: statusLabel(str(r.status)), statusRaw: str(r.status),
    guestName: str(r.guestName), partySize: num(r.partySize),
    area: typeof area.name === "string" && area.name ? area.name : null,
    preferredWindow: typeof r.preferredWindow === "string" && r.preferredWindow
      ? r.preferredWindow : null,
    occasion: typeof r.occasion === "string" && r.occasion ? r.occasion : null,
    position: typeof r.position === "number" ? r.position : null,
    estimatedWaitMinutes: typeof wait.max === "number" && Number.isFinite(wait.max) && wait.max >= 0
      ? { min: Math.max(0, Math.round(num(wait.min))), max: Math.round(wait.max) } : null,
    joinedAt: str(r.joinedAt),
    holdExpiresAt: typeof r.holdExpiresAt === "string" ? r.holdExpiresAt : null,
    tableLabel: typeof table.label === "string" && table.label ? table.label : null,
  };
}

/** Demo samples the /track tabs can find (labelled sample in the UI;
 *  same Maya Rahman / Jordan Lee sample rows as src/lib/sample/*). */
function sampleReservation(): LookedUpReservationView {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const freeUntil = new Date(day);
  freeUntil.setHours(19, 0, 0, 0);
  freeUntil.setDate(freeUntil.getDate() - 1);
  return {
    code: "EO-RES-7318", status: "Confirmed", statusRaw: "CONFIRMED",
    guestName: "Maya Rahman", partySize: 2,
    date: iso(day), timeLabel: "7:00 PM",
    area: "Dining Room", occasion: "Anniversary",
    depositRequiredCents: 0, depositStatus: "Not required",
    holdExpiresAt: null,
    cancellation: {
      freeCancellationUntil: freeUntil.toISOString(),
      freeCancellationNow: true,
      depositRefundableCents: 0, depositForfeitCents: 0,
    },
  };
}
export const SAMPLE_RESERVATION_CODE = "EO-RES-7318";
export const SAMPLE_WAITLIST_CODE = "EO-WAIT-1001";
export const SAMPLE_LOOKED_UP_WAITLIST: LookedUpWaitlistView = {
  code: SAMPLE_WAITLIST_CODE, status: "Waiting", statusRaw: "WAITING",
  guestName: "Jordan Lee", partySize: 2, area: null,
  preferredWindow: null, occasion: null, position: 1,
  estimatedWaitMinutes: { min: 5, max: 10 },
  joinedAt: "", holdExpiresAt: null, tableLabel: null,
};

function samplePhoneMatches(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits === SAMPLE_TRACK_PHONE_DIGITS ||
    digits === `1${SAMPLE_TRACK_PHONE_DIGITS}`;
}

/**
 * POST /public/reservations/{code}/lookup {phone}. Configured: real
 * reservation or the backend's exact error. Demo: only the labelled
 * sample EO-RES-7318 + sample phone resolves; else null (honest miss).
 */
export async function lookupReservation(
  code: string, phone: string,
): Promise<ApiResult<LookedUpReservationView | null>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.reservationLookup(code.trim().toUpperCase()),
    { phone: phone.trim() }, null, { auth: false },
  );
  if (res.isSample) {
    const found = code.trim().toUpperCase() === SAMPLE_RESERVATION_CODE &&
      samplePhoneMatches(phone);
    return { data: found ? sampleReservation() : null, isSample: true };
  }
  return { data: mapLookedUpReservation(res.data), isSample: false };
}

/**
 * POST /public/waitlist/{code}/lookup {phone}. The waitlist code is
 * the entry id from join (case-sensitive — never uppercased).
 * Configured: live position or exact backend error. Demo: only the
 * labelled sample entry + sample phone resolves; else null.
 */
export async function lookupWaitlist(
  code: string, phone: string,
): Promise<ApiResult<LookedUpWaitlistView | null>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.waitlistLookup(code.trim()),
    { phone: phone.trim() }, null, { auth: false },
  );
  if (res.isSample) {
    const found = code.trim().toUpperCase() === SAMPLE_WAITLIST_CODE &&
      samplePhoneMatches(phone);
    return { data: found ? SAMPLE_LOOKED_UP_WAITLIST : null, isSample: true };
  }
  return { data: mapLookedUpWaitlist(res.data), isSample: false };
}

export interface GiftBalanceResult { balanceCents: number; found: boolean }

export async function checkGiftBalance(code: string): Promise<ApiResult<GiftBalanceResult>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.giftBalance, { code }, null, { auth: false },
  );
  if (res.isSample) {
    return {
      data: code === "EO-GIFT-2500"
        ? { balanceCents: 7500, found: true }
        : { balanceCents: 0, found: false },
      isSample: true,
    };
  }
  const r = obj(res.data);
  return {
    data: { balanceCents: num(r.balanceCents), found: true },
    isSample: false,
  };
}

/* ------------------------- token-page API calls ------------------------ */
/* Public endpoints: auth:false so a signed-in session is never sent. */

export async function validateStaffInvite(token: string): Promise<ApiResult<StaffInviteView>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.staffInviteValidate, { token: token.trim() }, null,
    { auth: false },
  );
  return res.isSample
    ? { data: SAMPLE_INVITE, isSample: true }
    : { data: mapStaffInvite(res.data), isSample: false };
}

export async function acceptStaffInvite(input: {
  token: string; password: string; firstName?: string; lastName?: string;
}): Promise<ApiResult<{ message: string; email: string }>> {
  const res = await apiRequest<unknown>(
    "POST", ACCOUNT_ENDPOINTS.staffInviteAccept,
    buildAcceptInvitePayload(input), null, { auth: false },
  );
  if (res.isSample) {
    return {
      data: { message: "Staff account activated in the demo. Sign in with your new password.", email: SAMPLE_INVITE.email },
      isSample: true,
    };
  }
  const r = obj(res.data);
  return {
    data: {
      message: str(r.message, "Staff account activated. Log in with your new password."),
      email: str(r.email),
    },
    isSample: false,
  };
}

export async function newsletterTokenAction(
  kind: "confirm" | "unsubscribe", token: string,
): Promise<ApiResult<NewsletterResult>> {
  const path = kind === "confirm"
    ? ACCOUNT_ENDPOINTS.newsletterConfirm
    : ACCOUNT_ENDPOINTS.newsletterUnsubscribe;
  const res = await apiRequest<unknown>(
    "POST", path, { token: token.trim() }, null, { auth: false },
  );
  if (res.isSample) {
    return {
      data: {
        email: "you@example.com",
        message: kind === "confirm"
          ? "Subscription confirmed in the demo — no email was actually sent or stored."
          : "Unsubscribed in the demo — nothing was actually stored.",
        alreadySubscribed: false,
      },
      isSample: true,
    };
  }
  return { data: mapNewsletterResult(res.data, kind), isSample: false };
}
