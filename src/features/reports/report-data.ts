import { round2 } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { DISHES } from "@/lib/sample/menu";

/**
 * Shared report model for the dashboard Reports page AND the server PDF
 * route (`/api/reports/pdf`), so both always show identical figures.
 *
 * This is deterministic SAMPLE data (one sample day scaled per range),
 * labelled as such everywhere it is rendered or exported. When the
 * NestJS backend is live, replace `computeReportData` with a server-side
 * aggregate fetch — the shape below is the contract the UI/PDF consume.
 * Clients never send totals to the PDF route; only a date range.
 */
export const SAMPLE_START = "2026-11-01";

/** One sample day, scaled deterministically per range (demo maths, labelled). */
const DAY = {
  gmv: RESTAURANT.directRevenueToday,
  base: 540.2,
  revenue: 2847.15,
  covers: 95,
  orders: RESTAURANT.directOrdersToday,
  giftSold: 225,
  giftRedeemed: 75,
};

export interface ReportChannel { label: string; value: number }
export interface ReportDaypart { label: string; value: number; note: string }
export interface ReportDish { name: string; orders: number; revenue: number; margin: number }

export interface ReportData {
  days: number;
  factor: number;
  /** Commissionable base (excl. tax/tip/delivery/gift-card payments). */
  base: number;
  cardFees: number;
  /** Commission saved by direct ordering (0% marketplace commission). */
  saved: number;
  prevSaved: number;
  deltaPct: number;
  gmv: number;
  revenue: number;
  channels: ReportChannel[];
  covers: number;
  dayparts: ReportDaypart[];
  topDishes: ReportDish[];
  orders: number;
  giftSold: number;
  giftRedeemed: number;
  noShowRate: string;
  repeatGuests: string;
}

export function computeReportData(days: number): ReportData {
  const safeDays = Math.max(1, Math.floor(days));
  // Closed Mondays + weekday variation, deterministic from the sample day.
  const factor = safeDays === 1 ? 1 : round2(safeDays * 0.86);
  const base = round2(DAY.base * factor);
  const cardFees = round2(base * RESTAURANT.cardFeeRate);
  const saved = round2(base * RESTAURANT.commissionRate - cardFees);
  const prevSaved = round2(saved * 0.88);
  const revenue = round2(DAY.revenue * factor);
  const channels: ReportChannel[] = [
    { label: "Dine-in", value: round2(revenue * 0.58) },
    { label: "Direct pickup (0% marketplace commission)", value: round2(revenue * 0.17) },
    { label: "Direct delivery (0% marketplace commission)", value: round2(revenue * 0.12) },
    { label: "Private dining & events", value: round2(revenue * 0.09) },
    { label: "Gift cards sold", value: round2(revenue * 0.04) },
  ];
  const covers = Math.round(DAY.covers * factor);
  const dayparts: ReportDaypart[] = [
    { label: "Lunch (Sat\u2013Sun)", value: Math.round(covers * 0.18), note: "of 40 seats/service" },
    { label: "Early dinner 5\u20137 PM", value: Math.round(covers * 0.34), note: "of 64 seats/service" },
    { label: "Peak 7\u20139 PM", value: Math.round(covers * 0.36), note: "of 64 seats/service" },
    { label: "Late 9 PM+", value: Math.round(covers * 0.12), note: "of 48 seats/service" },
  ];
  const topDishes: ReportDish[] = [...DISHES]
    .filter((d) => !d.isSoldOut)
    .slice(0, 6)
    .map((d, i) => {
      const orders = Math.max(1, Math.round((42 - i * 6) * factor));
      const margin = d.costPrice ? Math.round(((d.price - d.costPrice) / d.price) * 100) : 0;
      return { name: d.name, orders, revenue: round2(orders * d.price), margin };
    })
    .sort((a, b) => b.orders - a.orders);
  return {
    days: safeDays,
    factor,
    base,
    cardFees,
    saved,
    prevSaved,
    deltaPct: prevSaved ? Math.round(((saved - prevSaved) / prevSaved) * 100) : 0,
    gmv: round2(DAY.gmv * factor),
    revenue,
    channels,
    covers,
    dayparts,
    topDishes,
    orders: Math.round(DAY.orders * factor),
    giftSold: round2(DAY.giftSold * factor),
    giftRedeemed: round2(DAY.giftRedeemed * factor),
    noShowRate: "3.1%",
    repeatGuests: "38%",
  };
}

/** Parse a strict YYYY-MM-DD calendar date to UTC ms, or null if invalid. */
export function parseISODateUTC(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [, y, mo, d] = m;
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d));
  const back = new Date(ms);
  // Reject overflow dates such as 2026-02-31 rolling into March.
  if (
    back.getUTCFullYear() !== Number(y) ||
    back.getUTCMonth() !== Number(mo) - 1 ||
    back.getUTCDate() !== Number(d)
  ) {
    return null;
  }
  return ms;
}

/** Inclusive day count for a YYYY-MM-DD range, or null if either is invalid. */
export function reportRangeDays(start: string, end: string): number | null {
  const a = parseISODateUTC(start);
  const b = parseISODateUTC(end);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000) + 1;
}
