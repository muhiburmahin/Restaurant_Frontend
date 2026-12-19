import { RESTAURANT } from "@/lib/constants/restaurant";
import { countLabel, zonedWallTimeToDate } from "@/lib/format";

export interface TimeSlot {
  /** Display label, e.g. "7:30 PM" */
  time: string;
  /** 24h "HH:MM" for date maths / .ics */
  value: string;
  status: "available" | "full" | "past";
  seatsLeft: number;
}

/** Small deterministic PRNG so the same date + area always shows the same book. */
function seededRandom(seedText: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function label(hour24: number, minute: number): string {
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/**
 * Dinner slots 5:00–10:00 PM every half hour with deterministic
 * pseudo-availability seeded by date + area (sample book until the API
 * returns live slots). Peak hours fill more often; a few open slots
 * carry a low seatsLeft so the UI can flag "only a few seats left".
 */
export function generateSlots(dateISO: string, area: string): TimeSlot[] {
  const rand = seededRandom(`${dateISO}|${area}`);
  const now = new Date();
  const slots: TimeSlot[] = [];
  for (let mins = 17 * 60; mins <= 22 * 60; mins += 30) {
    const hour = Math.floor(mins / 60);
    const minute = mins % 60;
    const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const peak = mins >= 18 * 60 + 30 && mins <= 20 * 60 + 30;
    const roll = rand();
    const full = roll < (peak ? 0.42 : 0.18);
    const seatsLeft = full ? 0 : roll < 0.62 ? 2 + Math.floor(rand() * 3) : 6 + Math.floor(rand() * 9);
    // Slot wall time is restaurant-local (batch 51), not browser-local.
    const slotDate = zonedWallTimeToDate(dateISO, value);
    const past = slotDate.getTime() <= now.getTime() + 30 * 60 * 1000;
    slots.push({
      time: label(hour, minute),
      value,
      status: past ? "past" : full ? "full" : "available",
      seatsLeft: past ? 0 : seatsLeft,
    });
  }
  // Never present a completely full evening in the demo book: if every
  // future slot rolled full, reopen the earliest one.
  if (slots.every((s) => s.status !== "available")) {
    const first = slots.find((s) => s.status === "full");
    if (first) {
      first.status = "available";
      first.seatsLeft = 4;
    }
  }
  return slots;
}

export function isMonday(dateISO: string): boolean {
  return new Date(`${dateISO}T12:00:00`).getDay() === 1;
}

export function depositRequired(area: string, guests: number): boolean {
  return guests >= RESTAURANT.depositThreshold || area === "Chef's Counter";
}

export function depositAmount(area: string, guests: number): number {
  return depositRequired(area, guests) ? RESTAURANT.depositPerGuest * guests : 0;
}

export function reservationDateTime(dateISO: string, slotValue: string): Date {
  return zonedWallTimeToDate(dateISO, slotValue);
}

export interface CancellationTerms {
  hoursUntil: number;
  freeCancellation: boolean;
  /** Amount forfeited if cancelled now (0 when free or no deposit). */
  forfeitAmount: number;
  deadline: Date;
}

/** Policy maths shown before a guest confirms cancellation. */
export function cancellationTerms(
  dateISO: string,
  slotValue: string,
  deposit: number,
  windowHours: number = RESTAURANT.cancellationWindowHours,
): CancellationTerms {
  const start = reservationDateTime(dateISO, slotValue);
  const deadline = new Date(start.getTime() - windowHours * 60 * 60 * 1000);
  const hoursUntil = (start.getTime() - Date.now()) / (60 * 60 * 1000);
  const freeCancellation = Date.now() <= deadline.getTime();
  return {
    hoursUntil,
    freeCancellation,
    forfeitAmount: freeCancellation ? 0 : deposit,
    deadline,
  };
}

function icsStamp(d: Date): string {
  // Absolute UTC stamp (batch 51): a floating local stamp landed in the
  // guest's own zone, hours off for anyone outside the restaurant's.
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00Z`;
}

/** Build a downloadable .ics calendar file for a confirmed reservation. */
export function buildIcs(opts: {
  code: string;
  dateISO: string;
  slotValue: string;
  area: string;
  guests: number;
  guestName: string;
}): string {
  const start = reservationDateTime(opts.dateISO, opts.slotValue);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ember & Oak//Reservations//EN",
    "BEGIN:VEVENT",
    `UID:${opts.code}@emberandoak.example`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:Dinner at ${RESTAURANT.name} (${opts.code})`,
    `LOCATION:${RESTAURANT.name}\\, ${RESTAURANT.address}`,
    `DESCRIPTION:Table for ${opts.guests} in the ${opts.area} under ${opts.guestName}. Confirmation ${opts.code}. Running late? Call ${RESTAURANT.phone}. Free cancellation up to ${countLabel(RESTAURANT.cancellationWindowHours, "hour")} before.`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function downloadIcs(filename: string, contents: string): void {
  const blob = new Blob([contents], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function formatCardNumber(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");
}

export function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

/** Move focus to the first invalid field (ids match schema field names). */
export function focusFirstError<K extends string>(
  errors: Partial<Record<K, string>> | Record<string, string>,
  order: readonly K[],
): void {
  const first = order.find((key) => errors[key]);
  if (!first) return;
  requestAnimationFrame(() => {
    document.getElementById(first)?.focus({ preventScroll: false });
  });
}
