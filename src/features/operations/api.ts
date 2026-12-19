import {
  API_BASE_URL,
  apiRequest,
  isBackendConfigured,
  refreshSession,
} from "@/lib/api/client";
import { accessToken } from "@/lib/auth/session";
import { isRecord } from "@/lib/guards";
import { formatInstantDateTimeLabel } from "@/lib/format";

/**
 * Shared admin API helpers for the dashboard finance / operations /
 * reports / settings surfaces (push #2).
 *
 * Transport rules (docs/api-contract.md): paths carry /api/v1, money is
 * integer cents, lists are { items, meta }, auth is Bearer (attached by
 * apiRequest for mutations and, with { auth: true }, for admin reads).
 * Demo mode (no backend configured) returns the caller's labelled
 * sample fallback without fetching; configured mode surfaces real
 * ApiErrors — callers must only update UI state after success.
 */

export { isBackendConfigured };

export type Rec = Record<string, unknown>;

export const rec = (v: unknown): Rec => (isRecord(v) ? v : {});

/**
 * Exact-map lookup by an untrusted string key: returns the value only
 * when the key is one of the map's own keys, else undefined. Lets label
 * maps be Record<RawCode, Label> instead of Record<string, string>
 * without an assertion at every call site.
 */
export function lookup<K extends string, V>(
  map: Partial<Record<K, V>>, key: string,
): V | undefined {
  // Assertion justified: Object.entries widens a generic Record<K, V>
  // to [string, unknown][]; entries of this map are [K, V] by construction.
  for (const [k, v] of Object.entries(map) as [string, V][]) {
    if (k === key) return v;
  }
  return undefined;
}
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : v == null ? fallback : String(v);
export const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
export const bool = (v: unknown): boolean => v === true;
/** Integer cents -> dollars (view models stay in dollars). */
export const cents = (v: unknown): number => Math.round(num(v)) / 100;
export const toCents = (dollars: number): number => Math.round(dollars * 100);

/** Items of a { items, meta } list payload (bare arrays tolerated). */
export function listItems(data: unknown): Rec[] {
  if (Array.isArray(data)) return data.map(rec);
  return arr(rec(data).items).map(rec);
}

/** Backend list total (meta.total); bare arrays / no meta = shown count. */
export function listTotal(data: unknown): number {
  const items = listItems(data);
  const total = rec(rec(data).meta).total;
  return typeof total === "number" && Number.isFinite(total) ? total : items.length;
}

export const dateOnly = (v: unknown): string => str(v).slice(0, 10);

export function dateTimeLabel(v: unknown): string {
  return formatInstantDateTimeLabel(str(v)) ?? "—";
}

/** "PARTIALLY_REDEEMED" -> "Partially redeemed"; "PAID" -> "Paid". */
export function titleEnum(v: unknown): string {
  const s = str(v).replace(/_/g, " ").toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : "—";
}

const enc = encodeURIComponent;
export const adminPath = (path: string): string => `/api/v1/admin${path}`;
export const withQuery = (
  path: string, q: Record<string, string | number | undefined>,
): string => {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
};

/** Authenticated admin GET. Fallback is only used in demo mode. */
export async function adminGet<T>(path: string, fallback: T): Promise<T> {
  const { data } = await apiRequest<T>("GET", path, undefined, fallback, { auth: true });
  return data;
}

export async function adminList(path: string, limit = 100): Promise<Rec[]> {
  const data = await adminGet<unknown>(withQuery(path, { page: 1, limit }), { items: [] });
  return listItems(data);
}

/** Capped list + backend total, for "Showing first 100 of N" notes. */
export interface AdminListPage { items: Rec[]; total: number }
export async function adminListPage(path: string, limit = 100, page = 1): Promise<AdminListPage> {
  const data = await adminGet<unknown>(withQuery(path, { page, limit }), { items: [] });
  return { items: listItems(data), total: listTotal(data) };
}

/**
 * Authenticated admin mutation. Every caller reads fields defensively
 * off the returned record (demo mode: the empty fallback), so the
 * result is narrowed to Rec here instead of a caller-chosen generic
 * the transport cannot actually guarantee.
 */
export async function adminMutate(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Rec> {
  const { data } = await apiRequest<unknown>(method, path, body, {}, { auth: true });
  return rec(data);
}

export const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : "Something went wrong — please try again.";

/**
 * Run named loads in parallel; failures are collected (labelled) instead
 * of failing the whole page, so one permission-gated section does not
 * blank the rest. Configured-mode errors are shown, never masked.
 */
export async function settle<T extends Record<string, () => Promise<unknown>>>(
  jobs: T,
): Promise<{ data: { [K in keyof T]: Awaited<ReturnType<T[K]>> | null }; errors: string[] }> {
  const entries = Object.entries(jobs);
  const results = await Promise.allSettled(entries.map(([, fn]) => fn()));
  const data: Record<string, unknown> = {};
  const errors: string[] = [];
  results.forEach((r, i) => {
    const key = entries[i][0];
    if (r.status === "fulfilled") data[key] = r.value;
    else {
      data[key] = null;
      errors.push(`${key}: ${errMessage(r.reason)}`);
    }
  });
  // Assertion justified: data was built key-by-key from T's own entries
  // above; TS cannot express that construction as the mapped type.
  return { data: data as { [K in keyof T]: Awaited<ReturnType<T[K]>> | null }, errors };
}

/* ------------------------------- exports ------------------------------- */

/** UI export labels offered on the finance/operations/settings pages. */
export type ExportLabel =
  | "Payments" | "Gift card ledger" | "Loyalty ledger" | "Customers"
  | "Reservations" | "Orders" | "Menu" | "Audit log" | "Consent records";
/** Backend export types (exports.validation.ts). */
export type BackendExportType =
  | "payments" | "gift-cards" | "customers" | "reservations"
  | "orders" | "enquiries" | "reviews";

/** Backend export types (exports.validation.ts) keyed by UI label. */
export const EXPORT_TYPE_BY_LABEL: Record<ExportLabel, BackendExportType | null> = {
  Payments: "payments",
  "Gift card ledger": "gift-cards",
  // No loyalty-ledger export type exists; customers carries points.
  "Loyalty ledger": "customers",
  Customers: "customers",
  Reservations: "reservations",
  Orders: "orders",
  // Backend has no menu / audit-log / consent export type.
  Menu: null,
  "Audit log": null,
  "Consent records": null,
};

export const EXPORT_LABEL_BY_TYPE: Record<BackendExportType, string> = {
  payments: "Payments",
  "gift-cards": "Gift card ledger",
  customers: "Customers",
  reservations: "Reservations",
  orders: "Orders",
  enquiries: "Enquiries",
  reviews: "Reviews",
};

/** Export job status as labelled in the UI (backend enum, mapped). */
export type ExportJobStatus =
  | "Queued" | "Processing" | "Ready" | "Failed" | "Expired";

export interface ExportJobView {
  id: string;
  /** UI label. */
  type: string;
  kind: string;
  rawType: string;
  rows: number;
  created: string;
  requestedBy: string;
  requestedAt: string;
  status: ExportJobStatus;
  hasFile: boolean;
}

type BackendExportStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "EXPIRED";
const EXPORT_STATUS: Record<BackendExportStatus, ExportJobStatus> = {
  PENDING: "Queued",
  RUNNING: "Processing",
  COMPLETED: "Ready",
  FAILED: "Failed",
  EXPIRED: "Expired",
};

export function mapExportJob(raw: unknown): ExportJobView {
  const j = rec(raw);
  const rawType = str(j.type);
  const label = lookup(EXPORT_LABEL_BY_TYPE, rawType) ?? titleEnum(rawType);
  return {
    id: str(j.id),
    type: label,
    kind: label,
    rawType,
    rows: num(j.rowCount),
    created: dateOnly(j.createdAt),
    requestedBy: str(j.requestedById, "—") || "—",
    requestedAt: dateTimeLabel(j.createdAt),
    // Unknown/future backend statuses surface as Failed, never as a
    // label the UI has no tone/action for.
    status: lookup(EXPORT_STATUS, str(j.status)) ?? "Failed",
    hasFile: bool(j.hasFile),
  };
}

export async function listExports(pageNum = 1): Promise<{ items: ExportJobView[]; total: number }> {
  const page = await adminListPage(adminPath("/exports"), 100, pageNum);
  return { items: page.items.map(mapExportJob), total: page.total };
}

export async function createExport(
  label: ExportLabel,
  range?: { from?: string; to?: string },
): Promise<ExportJobView> {
  const type = lookup(EXPORT_TYPE_BY_LABEL, label);
  if (!type) {
    throw new Error(
      `The backend has no “${label}” export type (orders, reservations, customers, gift-cards, payments, enquiries, reviews only).`,
    );
  }
  const body: Rec = { type, format: "CSV" };
  if (range?.from) body.from = range.from;
  if (range?.to) body.to = range.to;
  const job = await adminMutate("POST", adminPath("/exports"), body);
  return mapExportJob(job);
}

async function authedFetch(
  path: string, init: { method: "GET" | "POST"; body?: BodyInit },
): Promise<Response> {
  if (!API_BASE_URL) throw new Error("Backend is not configured (demo mode).");
  const send = () => {
    const token = accessToken();
    return fetch(`${API_BASE_URL}${path}`, {
      method: init.method,
      body: init.body,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  };
  let res = await send();
  if (res.status === 401 && (await refreshSession())) res = await send();
  return res;
}

async function throwEnvelope(res: Response): Promise<never> {
  const body: unknown = await res.json().catch(() => null);
  throw new Error(str(rec(body).message) || `Request failed (HTTP ${res.status}).`);
}

/** GET /admin/exports/:id/download — a file stream, not JSON. */
export async function downloadExportFile(id: string): Promise<{ blob: Blob; filename: string }> {
  const res = await authedFetch(adminPath(`/exports/${enc(id)}/download`), { method: "GET" });
  if (!res.ok) await throwEnvelope(res);
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `ember-oak-export-${id}.csv`;
  return { blob: await res.blob(), filename };
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** POST /admin/media/upload — multipart file + altText. */
export async function uploadMedia(file: File, altText: string): Promise<Rec> {
  const form = new FormData();
  form.append("file", file);
  if (altText.trim()) form.append("altText", altText.trim());
  const res = await authedFetch(adminPath("/media/upload"), { method: "POST", body: form });
  if (!res.ok) await throwEnvelope(res);
  const body: unknown = await res.json().catch(() => null);
  return rec(rec(body).data ?? body);
}
