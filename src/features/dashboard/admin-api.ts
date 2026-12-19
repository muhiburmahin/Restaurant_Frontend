import { apiRequest, isBackendConfigured, type ApiResult } from "@/lib/api/client";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { ADMIN_ORDERS, ADMIN_RESERVATIONS } from "@/lib/sample/admin";
import { ENQUIRIES } from "@/lib/sample/enquiries";
import { REVIEWS, REVIEW_DISTRIBUTION } from "@/lib/sample/reviews";
import { WAITLIST } from "@/lib/sample/waitlist";
import type {
  AdminOrder, AdminReservation, Enquiry, Review,
} from "@/lib/types";
import { isRecord } from "@/lib/guards";
import { lookup } from "@/features/operations/api";
import { durationMinutes, formatAgeLabel, formatInstantTimeLabel, formatMinutes, formatWallTimeLabel, money, moneyExact } from "@/lib/format";

/**
 * Dashboard-core admin API (push #2): overview summary/checklist,
 * notification logs, reservations, orders, enquiries, reviews,
 * waitlist — wired to the real NestJS backend (apps/api).
 *
 * Contract (docs/api-contract.md): paths carry /api/v1, envelope is
 * unwrapped by apiRequest, Bearer auth via { auth: true }, money is
 * integer cents on the wire and dollars in view models, lists are
 * { items, meta } with page/limit/sort/search. Demo mode (no
 * NEXT_PUBLIC_API_BASE_URL) returns the labelled sample fallback;
 * a configured backend surfaces real 401/403/409 errors — nothing
 * here fakes success.
 */

const enc = encodeURIComponent;

export const ADMIN_PATHS = {
  summary: "/api/v1/admin/dashboard/summary",
  checklist: "/api/v1/admin/dashboard/checklist",
  checklistItem: (id: string) => `/api/v1/admin/dashboard/checklist/${enc(id)}`,
  notificationLogs: "/api/v1/admin/notifications/logs",
  notificationRetry: (id: string) =>
    `/api/v1/admin/notifications/logs/${enc(id)}/retry`,
  reservations: "/api/v1/admin/reservations",
  reservation: (id: string) => `/api/v1/admin/reservations/${enc(id)}`,
  reservationStatus: (id: string) =>
    `/api/v1/admin/reservations/${enc(id)}/status`,
  reservationNotes: (id: string) =>
    `/api/v1/admin/reservations/${enc(id)}/notes`,
  orders: "/api/v1/admin/orders",
  order: (id: string) => `/api/v1/admin/orders/${enc(id)}`,
  orderStatus: (id: string) => `/api/v1/admin/orders/${enc(id)}/status`,
  orderCancel: (id: string) => `/api/v1/admin/orders/${enc(id)}/cancel`,
  enquiries: "/api/v1/admin/enquiries",
  enquiry: (id: string) => `/api/v1/admin/enquiries/${enc(id)}`,
  enquiryAssign: (id: string) => `/api/v1/admin/enquiries/${enc(id)}/assign`,
  enquiryQuote: (id: string) => `/api/v1/admin/enquiries/${enc(id)}/quote`,
  reviews: "/api/v1/admin/reviews",
  reviewStats: "/api/v1/admin/reviews/stats",
  reviewModerate: (id: string) => `/api/v1/admin/reviews/${enc(id)}/moderate`,
  reviewPin: (id: string) => `/api/v1/admin/reviews/${enc(id)}/pin`,
  reviewReply: (id: string) => `/api/v1/admin/reviews/${enc(id)}/reply`,
  reviewRecovery: (id: string) => `/api/v1/admin/reviews/${enc(id)}/recovery`,
  waitlist: "/api/v1/admin/waitlist",
  waitlistNotify: (id: string) => `/api/v1/admin/waitlist/${enc(id)}/notify`,
  waitlistSeat: (id: string) => `/api/v1/admin/waitlist/${enc(id)}/seat`,
  waitlistRemove: (id: string) => `/api/v1/admin/waitlist/${enc(id)}/remove`,
  restaurant: "/api/v1/public/restaurant",
  walkInWait: "/api/v1/admin/restaurant-config/walk-in-wait",
  locationSettings: (id: string) =>
    `/api/v1/admin/restaurant-config/locations/${enc(id)}/settings`,
} as const;

/** Build a list path with page/limit/sort/search + extra filters. */
export function listPath(
  base: string,
  params: Record<string, string | number | undefined> = {},
): string {
  const q = new URLSearchParams();
  const merged: Record<string, string | number | undefined> = {
    page: 1, limit: 100, ...params,
  };
  for (const [k, v] of Object.entries(merged)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  return `${base}?${q.toString()}`;
}

/* ------------------------- defensive raw helpers ------------------------ */

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (isRecord(v) ? v : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : fallback;
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const bool = (v: unknown): boolean => v === true;
/** Integer cents on the wire -> dollars in view models. */
export const cents = (v: unknown): number => num(v) / 100;
export const toCents = (dollars: number): number => Math.round(dollars * 100);

export interface PageMeta { page: number; limit: number; total: number }
export interface AdminList<T> {
  items: T[];
  meta: PageMeta;
  statusCounts: Record<string, number>;
}

function mapList<T>(
  raw: unknown,
  mapItem: (item: unknown) => T,
): AdminList<T> {
  const r = obj(raw);
  const items = arr(r.items).map(mapItem);
  const meta = obj(r.meta);
  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(r.statusCounts))) {
    if (typeof v === "number") counts[k] = v;
  }
  return {
    items,
    meta: {
      page: num(meta.page, 1),
      limit: num(meta.limit, items.length),
      total: num(meta.total, items.length),
    },
    statusCounts: counts,
  };
}

/** "20:30" (24h wall clock) -> "8:30 PM"; invalid times pass through. */
export function formatWallTime(time: string): string {
  return formatWallTimeLabel(time);
}

/** ISO instant -> "7:15 PM" in the restaurant timezone when known. */
export function formatInstantTime(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  return formatInstantTimeLabel(iso, timeZone) ?? "—";
}

/** "2h ago" / "Yesterday" style age label from an ISO instant. */
export function ageLabel(iso: string | null | undefined, now = Date.now()): string {
  return formatAgeLabel(iso, now);
}

/* ------------------------------ summary -------------------------------- */

export type DashboardAlertType = "RESERVATION" | "ORDER" | "ENQUIRY" | "MENU";
export interface DashboardAlert {
  id: string;
  type: DashboardAlertType;
  severity: "high" | "medium";
  message: string;
  code: string;
}

export interface DashboardSummary {
  localFrom: string;
  timezone: string;
  coversBooked: number;
  coversSeated: number;
  coversToArrive: number;
  ordersTotal: number;
  /** null when financials are gated (no reports.read) — never faked. */
  directRevenue: number | null;
  revenueToday: number | null;
  financialsVisible: boolean;
  waitlistWaiting: number;
  newEnquiries: number;
  overdueEnquiries: number;
  reviewsPending: number;
  giftCardsSold: number | null;
  giftCardsSoldValue: number | null;
  giftCardsRedeemedValue: number | null;
  alerts: DashboardAlert[];
  /** Covers booked per local date (timeSeries buckets). */
  coversByDay: { label: string; covers: number }[];
  /** Revenue (total charged) per local date; nulls when gated. */
  revenueByDay: { label: string; value: number | null }[];
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : DAY_LABELS[d.getUTCDay()];
}

export function mapSummary(raw: unknown): DashboardSummary {
  const r = obj(raw);
  const range = obj(r.range);
  const reservations = obj(r.reservations);
  const byStatus = obj(reservations.byStatus);
  const seated = num(obj(byStatus.SEATED).covers);
  const coversBooked = num(reservations.coversBooked);
  const orders = obj(r.orders);
  const revenue = r.revenue ? obj(r.revenue) : null;
  const gift = r.giftCards ? obj(r.giftCards) : null;
  const needs = obj(r.needsAttention);
  const series = arr(r.timeSeries).map(obj);
  return {
    localFrom: str(range.localFrom),
    timezone: str(range.timezone, "America/New_York"),
    coversBooked,
    coversSeated: seated,
    coversToArrive: Math.max(0, coversBooked - seated),
    ordersTotal: num(orders.total),
    directRevenue: revenue ? cents(revenue.totalChargedCents) : null,
    revenueToday: revenue ? cents(revenue.totalChargedCents) : null,
    financialsVisible: bool(r.financialsVisible),
    waitlistWaiting: num(needs.waitlistWaiting),
    newEnquiries: num(r.enquiriesNew),
    overdueEnquiries: num(needs.overdueEnquiries),
    reviewsPending: num(r.reviewsPending),
    giftCardsSold: gift ? num(gift.soldCount) : null,
    giftCardsSoldValue: gift ? cents(gift.soldCents) : null,
    giftCardsRedeemedValue: gift ? cents(gift.redeemedCents) : null,
    alerts: arr(r.alerts).map((a) => {
      const x = obj(a);
      const rawType = str(x.type);
      return {
        id: str(x.id),
        // Unknown/future alert kinds link to reservations, as the
        // dashboard page's previous fallback did.
        type: rawType === "ORDER" || rawType === "ENQUIRY" || rawType === "MENU"
          ? rawType : "RESERVATION",
        severity: x.severity === "high" ? "high" : "medium",
        message: str(x.message), code: str(x.code),
      };
    }),
    coversByDay: series.map((b) => ({
      label: dayLabel(str(b.date)), covers: num(b.coversBooked),
    })),
    revenueByDay: series.map((b) => ({
      label: dayLabel(str(b.date)),
      value: typeof b.totalChargedCents === "number"
        ? cents(b.totalChargedCents) : null,
    })),
  };
}

export const SAMPLE_SUMMARY: DashboardSummary = {
  localFrom: "2026-12-18",
  timezone: "America/New_York",
  coversBooked: 20, coversSeated: 4, coversToArrive: 16,
  ordersTotal: RESTAURANT.directOrdersToday,
  directRevenue: RESTAURANT.directRevenueToday,
  revenueToday: 2847.15,
  financialsVisible: true,
  waitlistWaiting: WAITLIST.length,
  newEnquiries: ENQUIRIES.filter((e) => e.status === "New").length,
  overdueEnquiries: 1,
  reviewsPending: REVIEWS.filter((r) => r.status === "pending").length,
  giftCardsSold: 3, giftCardsSoldValue: 225, giftCardsRedeemedValue: 75,
  alerts: [
    { id: "a1", type: "RESERVATION", severity: "medium", code: "EO-RES-7330", message: "EO-RES-7330 (Tom Hart, party of 8, 8:30 PM) is still Pending — $200 deposit due." },
    { id: "a2", type: "ENQUIRY", severity: "high", code: "EO-CAT-9021", message: "Catering enquiry EO-CAT-9021 has waited 5h — past the 4h reply SLA." },
    { id: "a3", type: "MENU", severity: "medium", code: "", message: "12-Hour Short Rib is sold out (86'd) — 2 guest reorders were affected today." },
  ],
  coversByDay: [
    { label: "5 PM", covers: 6 }, { label: "6 PM", covers: 14 },
    { label: "7 PM", covers: 22 }, { label: "8 PM", covers: 26 },
    { label: "9 PM", covers: 18 }, { label: "10 PM", covers: 9 },
  ],
  revenueByDay: [
    { label: "Mon", value: 0 }, { label: "Tue", value: 1420 },
    { label: "Wed", value: 1685 }, { label: "Thu", value: 1930 },
    { label: "Fri", value: 2847 }, { label: "Sat", value: 0 },
    { label: "Sun", value: 0 },
  ],
};

export async function fetchSummary(
  range: "today" | "7d" = "today",
): Promise<ApiResult<DashboardSummary>> {
  const res = await apiRequest<unknown>(
    "GET", `${ADMIN_PATHS.summary}?range=${range}`, undefined,
    SAMPLE_SUMMARY, { auth: true },
  );
  return res.isSample
    ? { data: SAMPLE_SUMMARY, isSample: true }
    : { data: mapSummary(res.data), isSample: false };
}

/* ----------------------------- checklist -------------------------------- */

export interface ChecklistItem {
  id: string;
  label: string;
  phase: "OPENING" | "CLOSING";
  doneToday: boolean;
  doneBy: string | null;
}

export function mapChecklistItem(raw: unknown): ChecklistItem {
  const r = obj(raw);
  const by = r.lastDoneBy ? obj(r.lastDoneBy) : null;
  return {
    id: str(r.id), label: str(r.label),
    phase: str(r.phase) === "CLOSING" ? "CLOSING" : "OPENING",
    doneToday: bool(r.doneToday),
    doneBy: by
      ? [str(by.firstName), str(by.lastName)].filter(Boolean).join(" ") || null
      : null,
  };
}

export const SAMPLE_CHECKLIST: ChecklistItem[] = [
  "Confirm tonight's pending parties and deposits",
  "Check the 86 board against the kitchen pass",
  "Reply to enquiries inside the 4-hour SLA",
  "Set walk-in wait before doors open",
  "Review flagged reviews (never hide a low rating)",
].map((label, i) => ({
  id: `sample-check-${i + 1}`, label, phase: "OPENING",
  doneToday: i < 2, doneBy: null,
}));

export async function fetchChecklist(): Promise<ApiResult<ChecklistItem[]>> {
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.checklist, undefined, SAMPLE_CHECKLIST, { auth: true },
  );
  if (res.isSample) return { data: SAMPLE_CHECKLIST, isSample: true };
  return { data: arr(obj(res.data).items).map(mapChecklistItem), isSample: false };
}

export async function toggleChecklistItem(
  item: ChecklistItem, done: boolean,
): Promise<ApiResult<ChecklistItem>> {
  const fallback = { ...item, doneToday: done };
  const res = await apiRequest<unknown>(
    "PATCH", ADMIN_PATHS.checklistItem(item.id), { done }, fallback,
    { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: { ...mapChecklistItem(res.data), doneBy: item.doneBy }, isSample: false };
}

export async function createChecklistItem(
  label: string, phase: "OPENING" | "CLOSING" = "OPENING",
): Promise<ApiResult<ChecklistItem>> {
  const fallback: ChecklistItem = {
    id: `sample-check-${Date.now()}`, label, phase, doneToday: false, doneBy: null,
  };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.checklist, { label, phase }, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapChecklistItem(res.data), isSample: false };
}

/* --------------------------- notification logs -------------------------- */

export interface NotificationLog {
  id: string;
  channel: string;
  templateKey: string;
  toAddress: string;
  subject: string;
  status: string;
  error: string | null;
  createdAt: string;
}

export function mapNotificationLog(raw: unknown): NotificationLog {
  const r = obj(raw);
  return {
    id: str(r.id), channel: str(r.channel),
    templateKey: str(r.templateKey), toAddress: str(r.toAddress),
    subject: str(r.subject), status: str(r.status),
    error: typeof r.error === "string" && r.error ? r.error : null,
    createdAt: str(r.createdAt),
  };
}

export const SAMPLE_NOTIFICATION_LOGS: NotificationLog[] = [
  { id: "sample-log-1", channel: "SMS", templateKey: "reservation.confirmed", toAddress: "(555) 010-2211", subject: "", status: "SENT", error: null, createdAt: "2026-12-18T23:02:00.000Z" },
  { id: "sample-log-2", channel: "EMAIL", templateKey: "enquiry.quoted", toAddress: "tom@example.com", subject: "Your Ember & Oak quote", status: "FAILED", error: "Mailbox unavailable", createdAt: "2026-12-18T22:41:00.000Z" },
];

export async function fetchNotificationLogs(
  status?: string,
  page = 1,
): Promise<ApiResult<AdminList<NotificationLog>>> {
  const fallback: AdminList<NotificationLog> = {
    items: SAMPLE_NOTIFICATION_LOGS,
    meta: { page: 1, limit: 100, total: SAMPLE_NOTIFICATION_LOGS.length },
    statusCounts: {},
  };
  const res = await apiRequest<unknown>(
    "GET",
    listPath(ADMIN_PATHS.notificationLogs, { page, sort: "createdAt:desc", status }),
    undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapList(res.data, mapNotificationLog), isSample: false };
}

export async function retryNotificationLog(
  log: NotificationLog,
): Promise<ApiResult<{ id: string; status: string }>> {
  const fallback = { id: log.id, status: "QUEUED" };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.notificationRetry(log.id), {}, fallback, { auth: true },
  );
  if (res.isSample) return { data: fallback, isSample: true };
  const r = obj(res.data);
  return { data: { id: str(r.id, log.id), status: str(r.status, "QUEUED") }, isSample: false };
}

/* ------------------------- restaurant controls -------------------------- */

export interface RestaurantControls {
  locationId: string | null;
  walkInWaitMinutes: number;
  orderingEnabled: boolean;
  orderingPaused: boolean;
  reservationsEnabled: boolean;
}

export function mapRestaurantControls(raw: unknown): RestaurantControls {
  const r = obj(raw);
  const location = obj(r.location);
  const wait = obj(r.walkInWait);
  const ordering = obj(r.ordering);
  return {
    locationId: typeof location.id === "string" ? location.id : null,
    walkInWaitMinutes: num(wait.minutes, RESTAURANT.walkInWaitMinutes),
    orderingEnabled: ordering.orderingEnabled !== false,
    orderingPaused: ordering.orderingPaused === true,
    reservationsEnabled: ordering.reservationsEnabled !== false,
  };
}

export const SAMPLE_CONTROLS: RestaurantControls = {
  locationId: null,
  walkInWaitMinutes: RESTAURANT.walkInWaitMinutes,
  orderingEnabled: true, orderingPaused: false, reservationsEnabled: true,
};

export async function fetchRestaurantControls(): Promise<ApiResult<RestaurantControls>> {
  // Public read: no Bearer token (would bypass the public cache).
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.restaurant, undefined, SAMPLE_CONTROLS,
  );
  return res.isSample
    ? { data: SAMPLE_CONTROLS, isSample: true }
    : { data: mapRestaurantControls(res.data), isSample: false };
}

export async function setWalkInWait(
  minutes: number,
): Promise<ApiResult<{ walkInWaitMinutes: number }>> {
  const fallback = { walkInWaitMinutes: minutes };
  const res = await apiRequest<unknown>(
    "PATCH", ADMIN_PATHS.walkInWait, { walkInWaitMinutes: minutes },
    fallback, { auth: true },
  );
  if (res.isSample) return { data: fallback, isSample: true };
  return {
    data: { walkInWaitMinutes: num(obj(res.data).walkInWaitMinutes, minutes) },
    isSample: false,
  };
}

export async function updateLocationSettings(
  locationId: string | null,
  patch: Partial<Pick<RestaurantControls,
    "orderingEnabled" | "orderingPaused" | "reservationsEnabled">>,
  fallback: RestaurantControls,
): Promise<ApiResult<RestaurantControls>> {
  if (!locationId) {
    // Demo mode has no location id; configured mode without one is a
    // real problem the caller must see, not a fake success. The
    // apiRequest demo path returns the fallback before any fetch.
    if (isBackendConfigured()) {
      throw new Error("Restaurant location is not loaded yet — reload and try again.");
    }
    return { data: { ...fallback, ...patch }, isSample: true };
  }
  const res = await apiRequest<unknown>(
    "PUT", ADMIN_PATHS.locationSettings(locationId), patch,
    { ...fallback, ...patch }, { auth: true },
  );
  return res.isSample
    ? { data: { ...fallback, ...patch }, isSample: true }
    : { data: { ...fallback, ...patch }, isSample: false };
}

/* ----------------------------- reservations ----------------------------- */

export interface ReservationRow extends AdminReservation {
  backendId: string;
  rawStatus: string;
  email: string;
  areaSlug: string;
  startsAt: string;
}

export type BackendReservationStatus =
  | "PENDING" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type ReservationStatusLabel =
  | "Pending" | "Confirmed" | "Seated" | "Completed" | "Cancelled" | "No-show";
export const RESERVATION_STATUS_LABELS:
  Record<BackendReservationStatus, ReservationStatusLabel> = {
    PENDING: "Pending", CONFIRMED: "Confirmed", SEATED: "Seated",
    COMPLETED: "Completed", CANCELLED: "Cancelled", NO_SHOW: "No-show",
  };
export const RESERVATION_STATUS_RAW:
  Record<ReservationStatusLabel, BackendReservationStatus> = {
    Pending: "PENDING", Confirmed: "CONFIRMED", Seated: "SEATED",
    Completed: "COMPLETED", Cancelled: "CANCELLED", "No-show": "NO_SHOW",
  };

type BackendReservationSource = "DIRECT_WEB" | "PHONE" | "GOOGLE" | "WALK_IN" | "ADMIN";
const SOURCE_LABELS: Record<BackendReservationSource, string> = {
  DIRECT_WEB: "Direct", PHONE: "Phone", GOOGLE: "Google",
  WALK_IN: "Walk-in", ADMIN: "Admin",
};

export function depositLabel(status: string, amount: number): string {
  if (!amount) return "Not required";
  const moneyLabel = amount % 1 === 0 ? money(amount).replace(/\.00$/, "") : moneyExact(amount);
  switch (status) {
    case "DEPOSIT_HELD": return `Pre-authorised ${moneyLabel}`;
    case "PAID": return `Paid ${moneyLabel}`;
    case "REFUNDED": case "PARTIALLY_REFUNDED": return "Released";
    case "DEPOSIT_FORFEITED": return `Forfeited ${moneyLabel}`;
    case "FAILED": return `Failed ${moneyLabel}`;
    default: return `Due ${moneyLabel}`;
  }
}

export function mapReservation(raw: unknown): ReservationRow {
  const r = obj(raw);
  const area = obj(r.area);
  const depositAmount = cents(r.depositRequiredCents);
  const rawStatus = str(r.status, "PENDING");
  return {
    backendId: str(r.id),
    code: str(r.code),
    time: formatWallTime(str(r.time)),
    date: str(r.date),
    guestName: str(r.guestName),
    phone: str(r.guestPhone),
    email: str(r.guestEmail),
    partySize: num(r.partySize),
    area: str(area.name, "Dining Room"),
    areaSlug: str(area.slug),
    occasion: str(r.occasion) || undefined,
    allergyNote: str(r.allergyNote) || undefined,
    status: lookup(RESERVATION_STATUS_LABELS, rawStatus) ?? rawStatus,
    rawStatus,
    depositStatus: depositLabel(str(r.depositStatus), depositAmount),
    source: lookup(SOURCE_LABELS, str(r.source)) ?? str(r.source, "Direct"),
    depositAmount,
    startsAt: str(r.startsAt),
  };
}

export const SAMPLE_RESERVATIONS: ReservationRow[] = ADMIN_RESERVATIONS.map((r) => ({
  ...r, backendId: r.code, email: "", areaSlug: "",
  rawStatus: lookup(RESERVATION_STATUS_RAW, r.status) ?? "CONFIRMED", startsAt: "",
}));

export async function fetchReservations(
  date?: string,
  page = 1,
): Promise<ApiResult<AdminList<ReservationRow>>> {
  const fallback: AdminList<ReservationRow> = {
    items: SAMPLE_RESERVATIONS,
    meta: { page: 1, limit: 100, total: SAMPLE_RESERVATIONS.length },
    statusCounts: {},
  };
  const res = await apiRequest<unknown>(
    "GET",
    listPath(ADMIN_PATHS.reservations, { page, sort: "startsAt:asc", date }),
    undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapList(res.data, mapReservation), isSample: false };
}

export interface ReservationStatusResult {
  row: ReservationRow;
  depositForfeit: number;
  depositRefund: number;
  message: string | null;
}

export async function setReservationStatus(
  row: ReservationRow, toLabel: ReservationStatusLabel, fallback: ReservationRow,
): Promise<ApiResult<ReservationStatusResult>> {
  const status = RESERVATION_STATUS_RAW[toLabel];
  const fb: ReservationStatusResult = {
    row: fallback, depositForfeit: 0, depositRefund: 0, message: null,
  };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.reservationStatus(row.backendId), { status },
    fb, { auth: true },
  );
  if (res.isSample) return { data: fb, isSample: true };
  const r = obj(res.data);
  return {
    data: {
      row: mapReservation(res.data),
      depositForfeit: cents(r.depositForfeitCents),
      depositRefund: cents(r.depositRefundCents),
      message: typeof r.message === "string" ? r.message : null,
    },
    isSample: false,
  };
}

export interface ReservationNote {
  id: string; body: string; createdAt: string;
}

export function mapReservationNote(raw: unknown): ReservationNote {
  const r = obj(raw);
  return { id: str(r.id), body: str(r.body), createdAt: str(r.createdAt) };
}

export async function fetchReservationDetail(
  id: string,
): Promise<ApiResult<ReservationRow>> {
  const fallback = SAMPLE_RESERVATIONS[0];
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.reservation(id), undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReservation(res.data), isSample: false };
}

export async function fetchReservationNotes(
  id: string,
): Promise<ApiResult<ReservationNote[]>> {
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.reservationNotes(id), undefined, [], { auth: true },
  );
  if (res.isSample) return { data: [], isSample: true };
  const r = obj(res.data);
  const items = Array.isArray(res.data) ? res.data : arr(r.items ?? r.notes);
  return { data: items.map(mapReservationNote), isSample: false };
}

export async function addReservationNote(
  id: string, body: string,
): Promise<ApiResult<ReservationNote>> {
  const fallback: ReservationNote = {
    id: `sample-note-${Date.now()}`, body, createdAt: new Date().toISOString(),
  };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.reservationNotes(id), { body }, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReservationNote(res.data), isSample: false };
}

export interface PhoneBookingInput {
  guestName: string; guestPhone: string; guestEmail?: string;
  date: string; time24: string; partySize: number;
  areaSlug?: string; occasion?: string;
}

export async function createAdminReservation(
  input: PhoneBookingInput, fallback: ReservationRow,
): Promise<ApiResult<ReservationRow>> {
  const body = {
    date: input.date, time: input.time24, partySize: input.partySize,
    guestName: input.guestName, guestPhone: input.guestPhone,
    source: "PHONE", policyAccepted: true,
    ...(input.guestEmail ? { guestEmail: input.guestEmail } : {}),
    ...(input.areaSlug ? { areaSlug: input.areaSlug } : {}),
    ...(input.occasion ? { occasion: input.occasion } : {}),
  };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.reservations, body, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReservation(res.data), isSample: false };
}

/* -------------------------------- waitlist ------------------------------ */

export interface WaitlistRow {
  backendId: string;
  code: string;
  position: number;
  name: string;
  phone: string;
  partySize: number;
  quotedWait: string;
  status: string;
  rawStatus: string;
  holdExpiresAt: string | null;
}

export function mapWaitlistEntry(raw: unknown): WaitlistRow {
  const r = obj(raw);
  const rawStatus = str(r.status, "WAITING");
  const wait = obj(r.estimatedWaitMinutes);
  const maxRaw = wait.max ?? r.estimatedWaitMinutes;
  const max = typeof maxRaw === "number" ? durationMinutes(maxRaw) : null;
  return {
    backendId: str(r.id), code: str(r.code),
    position: num(r.position), name: str(r.guestName),
    phone: str(r.guestPhone), partySize: num(r.partySize),
    quotedWait: max === null ? "—" : formatMinutes(max),
    status: rawStatus === "NOTIFIED" ? "Notified — 10-min hold"
      : rawStatus.charAt(0) + rawStatus.slice(1).toLowerCase(),
    rawStatus,
    holdExpiresAt: typeof r.holdExpiresAt === "string" ? r.holdExpiresAt : null,
  };
}

export const SAMPLE_WAITLIST: WaitlistRow[] = WAITLIST.map((w) => ({
  backendId: `sample-wait-${w.position}`, code: "", position: w.position,
  name: w.name, phone: "", partySize: w.partySize,
  quotedWait: w.quotedWait, status: w.status,
  rawStatus: w.status.startsWith("Notified") ? "NOTIFIED" : "WAITING",
  holdExpiresAt: null,
}));

export async function fetchWaitlist(page = 1): Promise<ApiResult<AdminList<WaitlistRow>>> {
  const fallback: AdminList<WaitlistRow> = {
    items: SAMPLE_WAITLIST,
    meta: { page: 1, limit: 100, total: SAMPLE_WAITLIST.length },
    statusCounts: {},
  };
  const res = await apiRequest<unknown>(
    "GET", listPath(ADMIN_PATHS.waitlist, { page, sort: "joinedAt:asc" }),
    undefined, fallback, { auth: true },
  );
  if (res.isSample) return { data: fallback, isSample: true };
  const list = mapList(res.data, mapWaitlistEntry);
  list.items = list.items.filter((w) =>
    ["WAITING", "NOTIFIED", "CLAIMED"].includes(w.rawStatus));
  return { data: list, isSample: false };
}

export async function waitlistAction(
  row: WaitlistRow, action: "notify" | "seat" | "remove",
  fallback: WaitlistRow,
): Promise<ApiResult<WaitlistRow>> {
  const path = action === "notify" ? ADMIN_PATHS.waitlistNotify(row.backendId)
    : action === "seat" ? ADMIN_PATHS.waitlistSeat(row.backendId)
    : ADMIN_PATHS.waitlistRemove(row.backendId);
  const fb = action === "notify" && !fallback.holdExpiresAt
    ? { ...fallback, holdExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString() }
    : fallback;
  const res = await apiRequest<unknown>(
    "POST", path, {}, fb, { auth: true },
  );
  return res.isSample
    ? { data: fb, isSample: true }
    : { data: mapWaitlistEntry(res.data), isSample: false };
}

/* --------------------------------- orders ------------------------------- */

export interface OrderRow extends AdminOrder {
  backendId: string;
  rawStatus: string;
  pickupCode: string | null;
  driverName: string | null;
  deliveryFee: number;
}

export type BackendOrderStatus =
  | "NEW" | "ACCEPTED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY"
  | "DELIVERED" | "COLLECTED" | "CANCELLED";
export type OrderStatusLabel =
  | "New" | "Accepted" | "Preparing" | "Ready" | "Out for delivery"
  | "Completed" | "Rejected";
export const ORDER_STATUS_LABELS: Record<BackendOrderStatus, OrderStatusLabel> = {
  NEW: "New", ACCEPTED: "Accepted", PREPARING: "Preparing",
  READY: "Ready", OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Completed", COLLECTED: "Completed", CANCELLED: "Rejected",
};

/** Next backend status for the kitchen pipeline, by fulfilment type. */
export function nextOrderStatus(
  row: Pick<OrderRow, "rawStatus" | "type">,
): BackendOrderStatus | null {
  switch (row.rawStatus) {
    case "NEW": return "ACCEPTED";
    case "ACCEPTED": return "PREPARING";
    case "PREPARING": return "READY";
    case "READY": return row.type === "Delivery" ? "OUT_FOR_DELIVERY" : "COLLECTED";
    case "OUT_FOR_DELIVERY": return "DELIVERED";
    default: return null;
  }
}

type BackendPaymentStatus =
  | "PAID" | "UNPAID" | "PENDING" | "PAY_AT_PICKUP" | "REFUNDED"
  | "PARTIALLY_REFUNDED" | "FAILED" | "DEPOSIT_HELD" | "DEPOSIT_FORFEITED";
const PAYMENT_LABELS: Record<BackendPaymentStatus, string> = {
  PAID: "Paid", UNPAID: "Unpaid", PENDING: "Pending",
  PAY_AT_PICKUP: "Pay at pickup", REFUNDED: "Refunded",
  PARTIALLY_REFUNDED: "Partly refunded", FAILED: "Failed",
  DEPOSIT_HELD: "Held", DEPOSIT_FORFEITED: "Forfeited",
};

export function mapOrder(raw: unknown, timeZone = "America/New_York"): OrderRow {
  const r = obj(raw);
  const rawStatus = str(r.status, "NEW");
  return {
    backendId: str(r.id),
    code: str(r.code),
    placedAt: formatInstantTime(str(r.placedAt), timeZone),
    promisedAt: formatInstantTime(
      typeof r.promisedAt === "string" ? r.promisedAt : null, timeZone),
    type: str(r.type) === "DELIVERY" ? "Delivery" : "Pickup",
    guestName: str(r.guestName),
    items: arr(r.items).map((i) => {
      const x = obj(i);
      return {
        name: str(x.name), qty: num(x.quantity, 1),
        price: cents(x.unitPriceCents),
      };
    }),
    subtotal: cents(r.subtotalCents),
    promo: cents(r.discountCents) + cents(r.pointsValueCents),
    tip: cents(r.tipCents),
    tax: cents(r.taxCents),
    giftApplied: cents(r.giftCardAppliedCents),
    total: cents(r.totalCents),
    paymentStatus: lookup(PAYMENT_LABELS, str(r.paymentStatus)) ?? str(r.paymentStatus),
    status: lookup(ORDER_STATUS_LABELS, rawStatus) ?? rawStatus,
    rawStatus,
    pickupCode: typeof r.pickupCode === "string" ? r.pickupCode : null,
    driverName: typeof r.driverName === "string" ? r.driverName : null,
    deliveryFee: cents(r.deliveryFeeCents),
  };
}

const SAMPLE_ORDER_RAW: Partial<Record<OrderStatusLabel, BackendOrderStatus>> = {
  New: "NEW", Preparing: "PREPARING", Ready: "READY", Completed: "COLLECTED",
};
export const SAMPLE_ORDERS: OrderRow[] = ADMIN_ORDERS.map((o) => ({
  ...o, backendId: o.code, rawStatus: lookup(SAMPLE_ORDER_RAW, o.status) ?? "NEW",
  pickupCode: null, driverName: null, deliveryFee: 0,
}));

export async function fetchOrders(page = 1): Promise<ApiResult<AdminList<OrderRow>>> {
  const fallback: AdminList<OrderRow> = {
    items: SAMPLE_ORDERS,
    meta: { page: 1, limit: 100, total: SAMPLE_ORDERS.length },
    statusCounts: {},
  };
  const res = await apiRequest<unknown>(
    "GET", listPath(ADMIN_PATHS.orders, { page, sort: "placedAt:desc" }),
    undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapList(res.data, (i) => mapOrder(i)), isSample: false };
}

export async function fetchOrderDetail(id: string): Promise<ApiResult<OrderRow>> {
  const fallback = SAMPLE_ORDERS[0];
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.order(id), undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapOrder(res.data), isSample: false };
}

export async function advanceOrder(
  row: OrderRow, fallback: OrderRow,
): Promise<ApiResult<OrderRow>> {
  const status = nextOrderStatus(row);
  if (!status) return { data: row, isSample: false };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.orderStatus(row.backendId), { status },
    fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapOrder(res.data), isSample: false };
}

export async function cancelOrder(
  row: OrderRow, reason: string, fallback: OrderRow,
): Promise<ApiResult<OrderRow>> {
  // Admin cancel route (orders.cancel permission, refund trigger);
  // the status route would need the same permission for CANCELLED.
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.orderCancel(row.backendId),
    { status: "CANCELLED", reason }, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapOrder(res.data), isSample: false };
}

/* -------------------------------- enquiries ----------------------------- */

export interface EnquiryRow extends Enquiry {
  backendId: string;
  code: string;
  rawStatus: string;
  rawType: string;
  phone: string;
  assignedTo: string | null;
  isOverdue: boolean;
  elapsedMinutes: number;
  slaHours: number;
}

export type BackendEnquiryType =
  | "PRIVATE_DINING" | "CATERING" | "EVENT_HOSTING" | "CORPORATE_GIFT"
  | "MEDIA_PRESS" | "CONTACT";
export const ENQUIRY_TYPE_LABELS: Record<BackendEnquiryType, string> = {
  PRIVATE_DINING: "Private Dining", CATERING: "Catering",
  EVENT_HOSTING: "Events", CORPORATE_GIFT: "Corporate Gift",
  MEDIA_PRESS: "Media / Press", CONTACT: "Contact",
};
export type BackendEnquiryStatus =
  | "NEW" | "CONTACTED" | "QUOTED" | "BOOKED" | "LOST" | "SPAM" | "ARCHIVED";
export type EnquiryStatusLabel =
  | "New" | "Contacted" | "Quoted" | "Booked" | "Lost" | "Spam" | "Archived";
export const ENQUIRY_STATUS_LABELS:
  Record<BackendEnquiryStatus, EnquiryStatusLabel> = {
    NEW: "New", CONTACTED: "Contacted", QUOTED: "Quoted",
    BOOKED: "Booked", LOST: "Lost", SPAM: "Spam", ARCHIVED: "Archived",
  };
export const ENQUIRY_STATUS_RAW:
  Record<EnquiryStatusLabel, BackendEnquiryStatus> = {
    New: "NEW", Contacted: "CONTACTED", Quoted: "QUOTED",
    Booked: "BOOKED", Lost: "LOST", Spam: "SPAM", Archived: "ARCHIVED",
  };

export function mapEnquiry(raw: unknown, now = Date.now()): EnquiryRow {
  const r = obj(raw);
  const rawStatus = str(r.status, "NEW");
  const rawType = str(r.type);
  const assigned = r.assignedTo ? obj(r.assignedTo) : null;
  const eventDate = str(r.eventDate).slice(0, 10);
  return {
    backendId: str(r.id),
    code: str(r.code),
    id: str(r.code) || str(r.id),
    type: lookup(ENQUIRY_TYPE_LABELS, rawType) ?? rawType,
    rawType,
    guestName: str(r.guestName),
    email: str(r.guestEmail),
    phone: str(r.guestPhone),
    eventDate,
    guests: num(r.guests),
    budgetRange: str(r.budgetRange, "—") || "—",
    status: lookup(ENQUIRY_STATUS_LABELS, rawStatus) ?? rawStatus,
    rawStatus,
    quoteTotal: cents(r.quoteTotalCents),
    depositDue: cents(r.depositDueCents),
    receivedAt: ageLabel(str(r.createdAt), now),
    message: str(r.message),
    assignedTo: assigned
      ? [str(assigned.firstName), str(assigned.lastName)]
          .filter(Boolean).join(" ") || null
      : null,
    isOverdue: bool(r.isOverdue),
    elapsedMinutes: num(r.elapsedMinutes),
    slaHours: num(r.slaHours, 4),
  };
}

export const SAMPLE_ENQUIRIES: EnquiryRow[] = ENQUIRIES.map((e) => ({
  ...e, backendId: e.id, code: e.id, phone: "", assignedTo: null,
  rawType: e.type === "Catering" ? "CATERING"
    : e.type === "Events" ? "EVENT_HOSTING" : "PRIVATE_DINING",
  rawStatus: lookup(ENQUIRY_STATUS_RAW, e.status) ?? "NEW",
  isOverdue: e.id === "EO-CAT-9021",
  elapsedMinutes: e.receivedAt.endsWith("h ago")
    ? Number(e.receivedAt.replace("h ago", "")) * 60 : 26 * 60,
  slaHours: 4,
}));

export async function fetchEnquiries(page = 1): Promise<ApiResult<AdminList<EnquiryRow>>> {
  const fallback: AdminList<EnquiryRow> = {
    items: SAMPLE_ENQUIRIES,
    meta: { page: 1, limit: 100, total: SAMPLE_ENQUIRIES.length },
    statusCounts: {},
  };
  const res = await apiRequest<unknown>(
    "GET", listPath(ADMIN_PATHS.enquiries, { page, sort: "createdAt:desc" }),
    undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapList(res.data, (i) => mapEnquiry(i)), isSample: false };
}

export async function fetchEnquiryDetail(id: string): Promise<ApiResult<EnquiryRow>> {
  const fallback = SAMPLE_ENQUIRIES[0];
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.enquiry(id), undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapEnquiry(res.data), isSample: false };
}

export async function setEnquiryStatus(
  row: EnquiryRow, toLabel: EnquiryStatusLabel, fallback: EnquiryRow,
  lostReason?: string,
): Promise<ApiResult<EnquiryRow>> {
  const status = ENQUIRY_STATUS_RAW[toLabel];
  const body = { status, ...(lostReason ? { lostReason } : {}) };
  const res = await apiRequest<unknown>(
    "PATCH", ADMIN_PATHS.enquiry(row.backendId), body, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapEnquiry(res.data), isSample: false };
}

export async function assignEnquiry(
  row: EnquiryRow, assignedToId: string | null, fallback: EnquiryRow,
): Promise<ApiResult<EnquiryRow>> {
  const res = await apiRequest<unknown>(
    "PATCH", ADMIN_PATHS.enquiryAssign(row.backendId),
    { assignedToId }, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapEnquiry(res.data), isSample: false };
}

export async function quoteEnquiry(
  row: EnquiryRow,
  input: { guests: number; perPerson: number; roomFee: number },
  fallback: EnquiryRow,
): Promise<ApiResult<EnquiryRow>> {
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.enquiryQuote(row.backendId),
    {
      guests: input.guests,
      perPersonCents: toCents(input.perPerson),
      roomFeeCents: toCents(input.roomFee),
      depositPercent: 25,
      sendToGuest: true,
    },
    fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapEnquiry(res.data), isSample: false };
}

/* --------------------------------- reviews ------------------------------ */

export interface ReviewRow extends Review {
  rawStatus: string;
  recoveryNote: string | null;
  recoveryTaskDueAt: string | null;
}

type BackendReviewSource =
  | "DIRECT_BOOKING" | "GOOGLE" | "TRIPADVISOR" | "YELP" | "OTHER";
export const REVIEW_SOURCE_LABELS: Record<BackendReviewSource, string> = {
  DIRECT_BOOKING: "Direct booking", GOOGLE: "Google",
  TRIPADVISOR: "TripAdvisor", YELP: "Yelp", OTHER: "Other",
};

/** Backend review status -> UI status; unknown values land in Pending
 *  (moderation queue) rather than being cast into the union. */
function reviewStatus(rawStatus: string): Review["status"] {
  switch (rawStatus) {
    case "PUBLISHED": return "published";
    case "FLAGGED": return "flagged";
    case "REJECTED": case "HIDDEN": return "hidden";
    default: return "pending";
  }
}

export function mapReview(raw: unknown): ReviewRow {
  const r = obj(raw);
  const rawStatus = str(r.status, "PENDING");
  const tags = arr(r.dishTags).filter(
    (t): t is string => typeof t === "string");
  return {
    id: str(r.id),
    author: str(r.authorName),
    rating: num(r.rating),
    text: str(r.body),
    source: lookup(REVIEW_SOURCE_LABELS, str(r.source)) ?? str(r.source),
    verifiedBooking: bool(r.isVerified),
    status: reviewStatus(rawStatus),
    rawStatus,
    date: str(r.createdAt).slice(0, 10),
    reply: typeof r.ownerReply === "string" && r.ownerReply
      ? r.ownerReply : undefined,
    pinned: bool(r.isPinned),
    dishTag: tags[0],
    recoveryNote: typeof r.recoveryNote === "string" ? r.recoveryNote : null,
    recoveryTaskDueAt: typeof r.recoveryTaskDueAt === "string"
      ? r.recoveryTaskDueAt : null,
  };
}

export interface ReviewStats {
  averageRating: number;
  totalPublished: number;
  distribution: { stars: number; count: number }[];
  byStatus: Record<string, number>;
  pinnedCount: number;
  maxPinned: number;
  replyRatePercent: number;
}

export function mapReviewStats(raw: unknown): ReviewStats {
  const r = obj(raw);
  const dist = obj(r.distribution);
  const byStatus: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(r.byStatus))) {
    if (typeof v === "number") byStatus[k] = v;
  }
  return {
    averageRating: num(r.averageRating),
    totalPublished: num(r.totalPublished),
    distribution: [5, 4, 3, 2, 1].map((stars) => ({
      stars, count: num(dist[String(stars)]),
    })),
    byStatus,
    pinnedCount: num(r.pinnedCount),
    maxPinned: num(r.maxPinned, 3),
    replyRatePercent: num(r.replyRatePercent),
  };
}

export const SAMPLE_REVIEWS: ReviewRow[] = REVIEWS.map((r) => ({
  ...r, rawStatus: r.status.toUpperCase(),
  recoveryNote: null, recoveryTaskDueAt: null,
}));

export const SAMPLE_REVIEW_STATS: ReviewStats = {
  averageRating: 4.6,
  totalPublished: REVIEW_DISTRIBUTION.reduce((s, d) => s + d.count, 0),
  distribution: REVIEW_DISTRIBUTION,
  byStatus: {
    PENDING: REVIEWS.filter((r) => r.status === "pending").length,
    PUBLISHED: REVIEWS.filter((r) => r.status === "published").length,
    FLAGGED: REVIEWS.filter((r) => r.status === "flagged").length,
  },
  pinnedCount: REVIEWS.filter((r) => r.pinned).length,
  maxPinned: 3,
  replyRatePercent: 0,
};

export async function fetchReviews(page = 1): Promise<ApiResult<AdminList<ReviewRow>>> {
  const fallback: AdminList<ReviewRow> = {
    items: SAMPLE_REVIEWS,
    meta: { page: 1, limit: 100, total: SAMPLE_REVIEWS.length },
    statusCounts: {},
  };
  const res = await apiRequest<unknown>(
    "GET", listPath(ADMIN_PATHS.reviews, { page, sort: "createdAt:desc" }),
    undefined, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapList(res.data, mapReview), isSample: false };
}

export async function fetchReviewStats(): Promise<ApiResult<ReviewStats>> {
  const res = await apiRequest<unknown>(
    "GET", ADMIN_PATHS.reviewStats, undefined, SAMPLE_REVIEW_STATS,
    { auth: true },
  );
  return res.isSample
    ? { data: SAMPLE_REVIEW_STATS, isSample: true }
    : { data: mapReviewStats(res.data), isSample: false };
}

export type ModerateAction = "approve" | "reject" | "hide" | "flag" | "unhide";

export async function moderateReview(
  row: ReviewRow, action: ModerateAction, fallback: ReviewRow,
  reason?: string,
): Promise<ApiResult<ReviewRow>> {
  const body = { action, ...(reason ? { reason } : {}) };
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.reviewModerate(row.id), body, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReview(res.data), isSample: false };
}

export async function pinReview(
  row: ReviewRow, pinned: boolean, fallback: ReviewRow,
): Promise<ApiResult<ReviewRow>> {
  const res = await apiRequest<unknown>(
    "PATCH", ADMIN_PATHS.reviewPin(row.id), { pinned }, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReview(res.data), isSample: false };
}

export async function replyToReview(
  row: ReviewRow, reply: string, fallback: ReviewRow,
): Promise<ApiResult<ReviewRow>> {
  const res = await apiRequest<unknown>(
    "POST", ADMIN_PATHS.reviewReply(row.id), { reply }, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReview(res.data), isSample: false };
}

export async function updateReviewRecovery(
  row: ReviewRow,
  input: { recoveryNote?: string; resolved?: boolean },
  fallback: ReviewRow,
): Promise<ApiResult<ReviewRow>> {
  const res = await apiRequest<unknown>(
    "PATCH", ADMIN_PATHS.reviewRecovery(row.id), input, fallback, { auth: true },
  );
  return res.isSample
    ? { data: fallback, isSample: true }
    : { data: mapReview(res.data), isSample: false };
}
