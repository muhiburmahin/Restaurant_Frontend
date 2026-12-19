import { apiRequest } from "@/lib/api/client";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { formatPercent, round2 } from "@/lib/format";
import { cents, num, rec, settle, str, type Rec } from "@/features/operations/api";
import type { ReportData } from "./report-data";

/**
 * Reports wiring: GET /admin/reports/{revenue,reservations,customers,
 * gift-cards,payments} with range presets (today|7d|30d|90d) or a
 * custom from/to (inclusive dates, max 366 days backend-side).
 * The mapper is pure and server-safe so the PDF route can reuse it
 * with a forwarded Bearer token.
 *
 * Backend gaps vs the sample model: no top-dishes or daypart report,
 * and no card-fee total — card fees stay an estimate at the
 * configured card-fee rate, and those two panels render empty when
 * connected rather than showing sample rows.
 */

export type ReportPreset = "today" | "7" | "30" | "90" | "custom";

export function reportRangeQuery(
  preset: ReportPreset, start: string, end: string,
): string {
  if (preset === "custom") {
    return `range=custom&from=${encodeURIComponent(start)}&to=${encodeURIComponent(end)}`;
  }
  const backend = preset === "today" ? "today" : `${preset}d`;
  return `range=${backend}`;
}

/** Previous equal-length window for a custom/preset range (dates). */
export function previousRange(start: string, end: string): { start: string; end: string } {
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
  const prevEnd = new Date(Date.parse(start) - 86_400_000).toISOString().slice(0, 10);
  const prevStart = new Date(Date.parse(prevEnd) - (days - 1) * 86_400_000)
    .toISOString().slice(0, 10);
  return { start: prevStart, end: prevEnd };
}

export interface RawReports {
  revenue: Rec | null;
  reservations: Rec | null;
  customers: Rec | null;
  giftCards: Rec | null;
  payments: Rec | null;
  previousRevenue: Rec | null;
}

export function mapReportsToReportData(raw: RawReports, days: number): ReportData {
  const revenue = rec(raw.revenue);
  const totals = rec(revenue.totals);
  const estimate = rec(revenue.commissionSavedEstimate);
  const reservations = rec(raw.reservations);
  const customers = rec(raw.customers);
  const gift = rec(raw.giftCards);

  const base = cents(totals.commissionableBaseCents);
  const commissionRate = estimate.commissionRatePercent !== undefined
    ? num(estimate.commissionRatePercent) / 100
    : RESTAURANT.commissionRate;
  const cardFees = round2(base * RESTAURANT.cardFeeRate);
  const saved = round2(
    (estimate.amountCents !== undefined
      ? cents(estimate.amountCents)
      : base * commissionRate) - cardFees,
  );

  const prevTotals = rec(rec(raw.previousRevenue).totals);
  const prevBase = cents(prevTotals.commissionableBaseCents);
  const prevSaved = round2(prevBase * commissionRate - prevBase * RESTAURANT.cardFeeRate);

  const orders = num(totals.orders);
  const giftSold = cents(gift.soldCents);
  const channels = (Array.isArray(revenue.byChannel) ? revenue.byChannel : [])
    .map((row) => {
      const c = rec(row);
      return {
        label: str(c.channel) === "direct-delivery"
          ? "Direct delivery (0% marketplace commission)"
          : "Direct pickup (0% marketplace commission)",
        value: cents(c.totalCents),
      };
    });
  if (giftSold > 0) channels.push({ label: "Gift cards sold", value: giftSold });

  return {
    days,
    factor: days,
    base,
    cardFees,
    saved,
    prevSaved,
    deltaPct: prevSaved ? Math.round(((saved - prevSaved) / Math.abs(prevSaved)) * 100) : 0,
    gmv: cents(totals.totalChargedCents),
    revenue: cents(totals.netAfterRefundsCents),
    channels,
    covers: num(reservations.totalCovers),
    dayparts: [],
    topDishes: [],
    orders,
    giftSold,
    giftRedeemed: cents(gift.redeemedCents),
    noShowRate: formatPercent(num(reservations.noShowRatePercent)),
    repeatGuests: formatPercent(num(customers.repeatGuestPercent)),
  };
}

export async function fetchReports(
  preset: ReportPreset, start: string, end: string, days: number,
): Promise<{ data: ReportData; errors: string[]; empty: boolean }> {
  const q = reportRangeQuery(preset, start, end);
  const prev = previousRange(start, end);
  const prevQ = reportRangeQuery("custom", prev.start, prev.end);
  const get = (name: string, query: string) => () =>
    apiRequest<Rec>("GET", `/api/v1/admin/reports/${name}?${query}`,
      undefined, {}, { auth: true }).then((r) => r.data);
  const { data, errors } = await settle({
    Revenue: get("revenue", q),
    Reservations: get("reservations", q),
    Customers: get("customers", q),
    "Gift cards": get("gift-cards", q),
    Payments: get("payments", q),
    "Previous revenue": get("revenue", prevQ),
  });
  const mapped = mapReportsToReportData({
    revenue: data.Revenue, reservations: data.Reservations,
    customers: data.Customers, giftCards: data["Gift cards"],
    payments: data.Payments, previousRevenue: data["Previous revenue"],
  }, days);
  return {
    data: mapped,
    errors,
    empty: mapped.orders === 0 && mapped.covers === 0 && mapped.giftSold === 0,
  };
}

/* ------------------------------- owner ROI ------------------------------ */

export interface RoiInputs {
  orders: string; aov: string; commission: string;
  cardFee: string; shift: number; websiteCost: string;
}

export interface RoiResultView {
  orderValue: number; shiftedValue: number; marketplaceCost: number;
  directCost: number; savedMonthly: number; savedYearly: number;
  cost: number | null; paybackMonths: number | null; netMonthly: number | null;
}

export interface RoiRequestBody {
  marketplaceOrdersPerMonth: number;
  avgOrderValueCents: number;
  commissionPercent: number;
  cardFeePercent: number;
  shiftPercent: number;
  websiteCostCents?: number;
}

export function roiRequestBody(inputs: RoiInputs): RoiRequestBody {
  const n = (v: string): number => {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  return {
    marketplaceOrdersPerMonth: n(inputs.orders),
    avgOrderValueCents: Math.round(n(inputs.aov) * 100),
    commissionPercent: n(inputs.commission),
    cardFeePercent: n(inputs.cardFee),
    shiftPercent: inputs.shift,
    ...(inputs.websiteCost.trim() !== ""
      ? { websiteCostCents: Math.round(n(inputs.websiteCost) * 100) }
      : {}),
  };
}

export function mapRoiResult(raw: unknown, inputs: RoiInputs): RoiResultView {
  const r = rec(raw);
  const n = (v: string): number => {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  const cost = inputs.websiteCost.trim() === "" ? null : n(inputs.websiteCost);
  const savedMonthly = cents(r.netMonthlySavingCents);
  return {
    orderValue: round2(n(inputs.orders) * n(inputs.aov)),
    shiftedValue: cents(r.shiftedGmvCents),
    marketplaceCost: cents(r.commissionAvoidedCents),
    directCost: cents(r.cardFeesCents),
    savedMonthly,
    savedYearly: cents(r.netAnnualSavingCents),
    cost,
    paybackMonths: r.paybackMonths === null || r.paybackMonths === undefined
      ? null : num(r.paybackMonths),
    netMonthly: cost !== null ? round2(savedMonthly - cost) : null,
  };
}

/** POST /public/roi/calculate (public; no auth header). */
export async function calculateRoi(inputs: RoiInputs): Promise<RoiResultView> {
  const { data } = await apiRequest<Rec>(
    "POST", "/api/v1/public/roi/calculate", roiRequestBody(inputs), {}, { auth: false });
  return mapRoiResult(data, inputs);
}
