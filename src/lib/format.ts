/** All money inputs here are DOLLARS (view models), never backend cents.
 *  money() matches the design board (batch 58): whole dollars render
 *  without cents ("$58" dish price, "$25/guest" deposit, "$100" gift
 *  card), cents appear only when present ("$58.50"). moneyExact() is
 *  the ledger form and always shows cents ("$77.00" total). A
 *  non-finite backend value renders "$—", never "$NaN". */
export function money(amount: number): string {
  if (!Number.isFinite(amount)) return "$—";
  const wholeDollars = Math.round(amount * 100) % 100 === 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD",
    minimumFractionDigits: wholeDollars ? 0 : 2, maximumFractionDigits: 2,
  }).format(amount);
}
export function moneyExact(amount: number): string {
  if (!Number.isFinite(amount)) return "$—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}
export function round2(n: number): number { return Math.round(n * 100) / 100; }
/** Grouped integer in the site locale (batch 53): bare toLocaleString()
 *  follows the viewer's locale, so server/client renders can disagree
 *  ("1,234" vs "1.234") and large counts lose grouping entirely. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-US").format(n);
}
/** File size in the upload form (batch 69): "512 B", "200 KB",
 *  "5.04 MB" — grouped, unit chosen by magnitude, two decimals under
 *  10 MB so a just-over-the-limit file never reads as the limit
 *  itself ("5.0 MB — the limit is 5 MB"). Non-finite/negative renders
 *  "—", never "NaN KB". Raw sizeKb interpolations showed "5120 KB"
 *  ungrouped and rounded a 200-byte file up to "1 KB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${formatNumber(Math.round(bytes))} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    const v = kb < 10 ? Math.round(kb * 10) / 10 : Math.round(kb);
    return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: kb < 10 ? 1 : 0, maximumFractionDigits: 1 }).format(v)} KB`;
  }
  const mb = kb / 1024;
  const v = mb < 10 ? Math.round(mb * 100) / 100 : Math.round(mb * 10) / 10;
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: mb < 10 ? 2 : 1, maximumFractionDigits: 2 }).format(v)} MB`;
}
/** Loyalty balance in the design's abbreviated unit (batch 65):
 *  "1,842 pts"; a non-finite backend value renders "— pts",
 *  never "NaN pts". Raw interpolations skipped grouping entirely. */
export function formatPoints(n: number): string {
  return `${formatNumber(n)} pts`;
}
/** Whole non-negative minutes from a backend duration (batch 66):
 *  floats round ("12.345678 min" never renders), negative/non-finite
 *  become null so callers can show "—" instead of "-5 min". */
export function durationMinutes(n: number): number | null {
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}
/** Abbreviated duration in the design form: "25 min", "— min" if invalid. */
export function formatMinutes(n: number): string {
  const m = durationMinutes(n);
  return m === null ? "— min" : `${formatNumber(m)} min`;
}
/** Wait range: "5–10 minutes", collapses when equal, swaps reversed
 *  bounds, null when either bound is not a real duration. */
export function formatMinuteRange(min: number, max: number): string | null {
  const a = durationMinutes(min); const b = durationMinutes(max);
  if (a === null || b === null) return null;
  const lo = Math.min(a, b); const hi = Math.max(a, b);
  if (lo === hi) return countLabel(hi, "minute");
  return `${formatNumber(lo)}–${formatNumber(hi)} minutes`;
}
/** Countdown clock (batch 67): "9:05", "1:02:03" past an hour.
 *  Fractional seconds round up so a live hold never shows 0:00 early;
 *  negative/non-finite clamp to "0:00" instead of "-1:-5"/"NaN:NaN". */
export function formatCountdown(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
/** Whole seconds left on a hold expiry (batch 67): null when the
 *  backend value is missing/unparseable (callers omit the countdown
 *  instead of rendering a raw invalid date), 0 once it has run out
 *  so callers can say "expired" rather than "ends in 0:00". */
export function holdRemainingSeconds(
  holdExpiresAt: string | null | undefined,
  nowMs: number,
): number | null {
  if (!holdExpiresAt || !Number.isFinite(nowMs)) return null;
  const expiryMs = new Date(holdExpiresAt).getTime();
  if (!Number.isFinite(expiryMs)) return null;
  return Math.max(0, Math.ceil((expiryMs - nowMs) / 1000));
}
/** "1 guest" / "2 guests" — count + correctly pluralised noun (batch 50). */
export function countLabel(n: number, singular: string, plural: string = `${singular}s`): string {
  return `${formatNumber(n)} ${n === 1 ? singular : plural}`;
}
/** Percent in percent units (25 -> "25%", 8.875 -> "8.875%" at 3dp):
 *  trims trailing zeros and absorbs float noise (0.29 * 100 renders
 *  "29%", never "28.999999999999996%"; batch 54). */
export function formatPercent(percent: number, maxDecimals = 1): string {
  if (!Number.isFinite(percent)) return "—%";
  const n = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0, maximumFractionDigits: maxDecimals,
  }).format(percent);
  return `${n}%`;
}
/** Signed change with direction arrow: "▲ 12%" / "▼ 12%" / "0%".
 *  A fall must never render with an up arrow (batch 54). */
/** Rating clamped to the 0-5 scale; non-finite backend values become 0
 *  rather than rendering "NaN" or overflowing the star row (batch 55). */
export function clampRating(rating: number): number {
  return Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;
}
/** One-decimal rating: 4.6666 -> "4.7", 5 -> "5.0", 7 -> "5.0" (batch 55). */
export function formatRating(rating: number): string {
  return clampRating(rating).toFixed(1);
}
/** "4.7 from 1,234 reviews" / "5.0 from 1 review" (batch 55). */
export function ratingSummary(rating: number, reviewCount: number): string {
  return `${formatRating(rating)} from ${countLabel(reviewCount, "review")}`;
}
export function formatDeltaPercent(deltaPct: number): string {
  if (!Number.isFinite(deltaPct) || deltaPct === 0) return "0%";
  return `${deltaPct > 0 ? "▲" : "▼"} ${formatPercent(Math.abs(deltaPct), 0)}`;
}
export function formatDate(iso: string): string {
  // A full instant belongs to the restaurant's calendar day, not the
  // viewer's (batch 59): 2026-12-19T01:00Z is still Dec 18 in New York.
  const dateOnly = iso.includes("T") ? instantDateISO(iso) : iso;
  if (!dateOnly || !isRealISODate(dateOnly)) return iso;
  const d = new Date(`${dateOnly}T12:00:00Z`);
  return d.toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}
/** "Dec 1 – Dec 19, 2026" / "Dec 30, 2026 – Jan 2, 2027" / single day
 *  collapses to formatDate (batch 60: report ranges rendered raw ISO
 *  "2026-12-01 → 2026-12-19" in the dashboard, CSV and PDF). Invalid
 *  input passes through unchanged, matching formatDate. */
export function formatDateRange(startISO: string, endISO: string, separator = " – "): string {
  const start = startISO.includes("T") ? instantDateISO(startISO) : startISO;
  const end = endISO.includes("T") ? instantDateISO(endISO) : endISO;
  if (!start || !end || !isRealISODate(start) || !isRealISODate(end)) {
    return `${startISO}${separator}${endISO}`;
  }
  if (start === end) return formatDate(start);
  const fmt = (iso: string, withYear: boolean) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "short", day: "numeric", timeZone: "UTC",
      ...(withYear ? { year: "numeric" as const } : {}),
    });
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmt(start, !sameYear)}${separator}${fmt(end, true)}`;
}

/** Local calendar date as yyyy-mm-dd (IsoDateString shape). */
export function todayISO(offsetDays = 0): string {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Restaurant wall-clock timezone (QA batch 40). The backend availability /
 * admin mappers already default to America/New_York; anything the UI labels
 * "restaurant local time" must convert through this zone, not the guest's
 * browser zone.
 */
export const RESTAURANT_TIME_ZONE = "America/New_York";

/** True only for a real calendar date in yyyy-mm-dd shape (2026-02-30 is
 *  rejected — Date.parse alone rolls it over to 2 March). */
export function isRealISODate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [, y, mo, d] = m;
  const back = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  return back.getUTCFullYear() === Number(y)
    && back.getUTCMonth() === Number(mo) - 1
    && back.getUTCDate() === Number(d);
}

/** Calendar date (yyyy-mm-dd) in `timeZone` at instant `now`. */
export function todayInTimeZone(timeZone: string = RESTAURANT_TIME_ZONE, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Instant for a wall-clock date + HH:MM in `timeZone` (DST-aware via Intl
 * offset iteration). Returns an invalid Date for malformed input so callers
 * can reject it instead of silently scheduling in the browser's zone.
 */
export function zonedWallTimeToDate(
  dateISO: string, timeHHMM: string, timeZone: string = RESTAURANT_TIME_ZONE,
): Date {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);
  const tm = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeHHMM);
  if (!dm || !tm || !isRealISODate(dateISO)) return new Date(Number.NaN);
  const wallAsUTC = Date.UTC(
    Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2]),
  );
  const offsetAt = (utcMs: number): number => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(utcMs));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return asUTC - Math.floor(utcMs / 1000) * 1000;
  };
  let utcMs = wallAsUTC - offsetAt(wallAsUTC);
  // Re-resolve once so times near a DST transition use the offset in force
  // at the resulting instant, not the offset at the naive guess.
  utcMs = wallAsUTC - offsetAt(utcMs);
  return new Date(utcMs);
}

/** yyyy-mm-dd shifted by whole days (UTC date maths, no DST drift). */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Restaurant-local calendar date (batch 51): guest-facing "today" and
 *  booking windows follow the restaurant's zone, not the browser's. */
export function restaurantTodayISO(offsetDays = 0, now: Date = new Date()): string {
  return addDaysISO(todayInTimeZone(RESTAURANT_TIME_ZONE, now), offsetDays);
}

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6,
};

/** Restaurant wall clock at `now`: date, Monday-first weekday, minutes. */
export function zonedClock(
  now: Date = new Date(), timeZone: string = RESTAURANT_TIME_ZONE,
): { dateISO: string; weekdayIndex: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    dateISO: todayInTimeZone(timeZone, now),
    weekdayIndex: WEEKDAY_INDEX[get("weekday")] ?? 0,
    minutes: Number(get("hour")) % 24 * 60 + Number(get("minute")),
  };
}

/** "5:00 PM" -> minutes since midnight; null when unparseable. */
export function parseClockLabel(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + Number(m[2]);
}

/** "19:30" -> "7:30 PM" (batch 59, one shared strict implementation:
 *  the dashboard copy accepted "25:99" and rendered "1:99 PM").
 *  Anything that is not a real 24h wall time passes through unchanged. */
export function formatWallTimeLabel(time24: string): string {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(time24.trim());
  if (!m) return time24;
  const h = Number(m[1]);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m[2]} ${h >= 12 ? "PM" : "AM"}`;
}

/** Calendar date (yyyy-mm-dd) an instant falls on in `timeZone`;
 *  null for a malformed instant instead of a bogus UTC slice. */
export function instantDateISO(
  iso: string | null | undefined,
  timeZone: string = RESTAURANT_TIME_ZONE,
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return todayInTimeZone(timeZone, d);
  } catch {
    return todayInTimeZone(RESTAURANT_TIME_ZONE, d);
  }
}

/** ISO instant -> "7:15 PM" in the restaurant zone (batch 59: the guest
 *  order tracker used the browser zone, so a promised pickup time
 *  shifted for anyone outside New York, and an invalid value rendered
 *  "Invalid Date"). Null when unparseable so callers can omit it. */
export function formatInstantTimeLabel(
  iso: string | null | undefined,
  timeZone: string = RESTAURANT_TIME_ZONE,
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric", minute: "2-digit", timeZone,
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric", minute: "2-digit", timeZone: RESTAURANT_TIME_ZONE,
    }).format(d);
  }
}

/** Relative age in the design forms (batch 68): "Just now", "12m ago",
 *  "5h ago", "Yesterday", "3 days ago", then weeks/months/years so a
 *  stale record never renders "3,650 days ago". A future instant
 *  (clock skew / scheduled row) previously clamped to "1m ago"; small
 *  skew reads "Just now", a clearly future instant shows its date
 *  instead of pretending it already happened. Invalid -> "—". */
export function formatAgeLabel(
  iso: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!iso || !Number.isFinite(nowMs)) return "—";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const diffMs = nowMs - t;
  if (diffMs < -60_000) return formatDate(iso);
  if (diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return countLabel(Math.floor(days / 7), "week") + " ago";
  if (days < 365) return countLabel(Math.floor(days / 30), "month") + " ago";
  return countLabel(Math.floor(days / 365), "year") + " ago";
}

/** ISO instant -> "Dec 19, 7:15 PM" in the restaurant zone (batch 68:
 *  staff last-login rendered "Invalid Date" for a malformed value and
 *  operations/track labels used the viewer's zone, so the same row
 *  showed different times to different staff). Null when unparseable
 *  so callers can show "—" instead of the raw backend string. */
export function formatInstantDateTimeLabel(
  iso: string | null | undefined,
  options: { weekday?: boolean } = {},
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    ...(options.weekday ? { weekday: "short" as const } : {}),
    month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit",
    timeZone: RESTAURANT_TIME_ZONE,
  }).format(d);
}

/** Is a venue-hours label ("5:00 PM – 12:00 AM" / "Closed") open at
 *  restaurant-local `minutes`? Null when the label cannot be parsed. */
export function isVenueOpen(venue: string, minutes: number): boolean | null {
  if (venue === "Closed") return false;
  const [open, close] = venue.split("–").map(parseClockLabel);
  if (open == null || close == null) return null;
  const closeAdj = close <= open ? close + 24 * 60 : close;
  return minutes >= open && minutes < closeAdj;
}

export function confirmationCode(prefix: string): string {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

/** Display form for a stored phone number (batch 61: the frontend strips
 *  spaces/parens/dashes before saving, so backend values like
 *  "+15550102211" rendered raw beside sample rows in the design form
 *  "(555) 010-2211"). North-American 10-digit (or 11 with leading 1)
 *  numbers get the design form; anything else (international, extension,
 *  already formatted, "—") passes through trimmed and unchanged. */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const raw = phone.trim();
  const digits = raw.replace(/\D/g, "");
  const national =
    digits.length === 10 ? digits
    : digits.length === 11 && digits.startsWith("1") ? digits.slice(1)
    : null;
  if (!national) return raw;
  return `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
}

/** One-line display address from backend parts (batch 63: parts were
 *  joined raw, so a trailing comma in addressLine1 rendered ", ," and a
 *  city already inside addressLine1 rendered twice, e.g. "128 Hearth
 *  Lane, Downtown, Downtown" in the footer, press kit and maps link).
 *  Whitespace/newlines collapse, empty and duplicate comma-segments
 *  (case-insensitive) drop; order and casing of first occurrence win. */
export function formatAddress(
  parts: readonly (string | null | undefined)[],
): string {
  const seen = new Set<string>();
  const segments: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    for (const raw of part.split(",")) {
      const segment = raw.replace(/\s+/g, " ").trim().replace(/;+$/, "").trim();
      const key = segment.toLowerCase();
      if (!segment || seen.has(key)) continue;
      seen.add(key);
      segments.push(segment);
    }
  }
  return segments.join(", ");
}
