import { apiPost, isBackendConfigured } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { areaSlug, centsToDollars } from "@/lib/api/mappers";
import type { TimeSlot } from "./booking";

/**
 * Live reservation availability — POST /api/v1/public/reservations/availability
 * (backend: ReservationsQueriesService.availability).
 *
 * Request DTO (strict): { date: "YYYY-MM-DD", partySize: 1..200,
 * areaSlug?, locationSlug? }.
 * Response data: { date, partySize, timezone, location:{slug,name},
 * closed, closedReason, policy:{bookingWindowDays,maxOnlinePartySize,
 * depositPerGuestCents,depositPartyThreshold,freeCancelHours,
 * graceMinutes}, areas:[{slug,name,requiresDeposit}],
 * slots:[{time:"HH:MM",startsAt,service,durationMinutes,available,
 * reason,availableAreas:[{slug,name,depositRequiredCents}],
 * depositRequiredCents|null}], anyAvailable, waitlistOffered }.
 *
 * Demo mode (no backend configured) never calls this: the wizard keeps
 * its labelled sample slots from booking.ts. With a backend configured,
 * failures throw ApiError with the backend's exact message.
 */

export interface AvailabilityArea {
  slug: string;
  name: string;
  requiresDeposit: boolean;
}

export interface AvailabilityPolicy {
  bookingWindowDays: number;
  maxOnlinePartySize: number;
  /** Dollars per guest (converted from depositPerGuestCents). */
  depositPerGuest: number;
  depositPartyThreshold: number;
  freeCancelHours: number;
  graceMinutes: number;
}

export interface AvailabilitySlot extends TimeSlot {
  service: string;
  durationMinutes: number;
  /** Backend reason when unavailable (full / too soon / no table fits). */
  reason: string | null;
  /** Exact server deposit for the requested area, dollars; null if full. */
  deposit: number | null;
  availableAreas: Array<{ slug: string; name: string; deposit: number }>;
}

export interface Availability {
  date: string;
  partySize: number;
  timezone: string;
  closed: boolean;
  closedReason: string | null;
  policy: AvailabilityPolicy;
  areas: AvailabilityArea[];
  slots: AvailabilitySlot[];
  anyAvailable: boolean;
  waitlistOffered: boolean;
}

/** Untrusted JSON -> string-keyed record ({} for anything else). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function rec(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}
function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** "19:30" -> "7:30 PM" (slot label the wizard already renders). */
export function slotLabel(value: string): string {
  const m = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return value;
  const hour24 = Number(m[1]);
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${m[2]} ${suffix}`;
}

/**
 * Map the backend availability payload to wizard slots.
 * `selectedAreaSlug` picks the exact per-area deposit; when omitted the
 * slot's own depositRequiredCents (area that would be assigned) is used.
 * The backend does not expose seats-left, so available slots carry a
 * large seatsLeft and the "only a few seats left" hint stays demo-only.
 */
export function mapAvailability(raw: unknown, selectedAreaSlug?: string): Availability {
  const data = rec(raw);
  const policy = rec(data.policy);
  const areas: AvailabilityArea[] = (Array.isArray(data.areas) ? data.areas : []).map((a) => {
    const area = rec(a);
    return {
      slug: str(area.slug),
      name: str(area.name),
      requiresDeposit: area.requiresDeposit === true,
    };
  });
  const slots: AvailabilitySlot[] = (Array.isArray(data.slots) ? data.slots : []).map((s) => {
    const slot = rec(s);
    const value = str(slot.time);
    const available = slot.available === true;
    const reason = typeof slot.reason === "string" ? slot.reason : null;
    const availableAreas = (Array.isArray(slot.availableAreas) ? slot.availableAreas : []).map(
      (a) => {
        const area = rec(a);
        return {
          slug: str(area.slug),
          name: str(area.name),
          deposit: centsToDollars(area.depositRequiredCents),
        };
      },
    );
    const areaDeposit = selectedAreaSlug
      ? availableAreas.find((a) => a.slug === selectedAreaSlug)?.deposit
      : undefined;
    const deposit = !available
      ? null
      : areaDeposit ??
        (typeof slot.depositRequiredCents === "number"
          ? centsToDollars(slot.depositRequiredCents)
          : null);
    // "Bookings need at least N minutes' notice" is a passed slot;
    // every other unavailable reason is a full seating.
    const tooSoon = !available && /notice|too soon/i.test(reason ?? "");
    return {
      time: slotLabel(value),
      value,
      status: available ? "available" : tooSoon ? "past" : "full",
      seatsLeft: available ? 99 : 0,
      service: str(slot.service),
      durationMinutes: num(slot.durationMinutes),
      reason,
      deposit,
      availableAreas,
    } satisfies AvailabilitySlot;
  });
  return {
    date: str(data.date),
    partySize: num(data.partySize),
    timezone: str(data.timezone),
    closed: data.closed === true,
    closedReason: typeof data.closedReason === "string" ? data.closedReason : null,
    policy: {
      bookingWindowDays: num(policy.bookingWindowDays),
      maxOnlinePartySize: num(policy.maxOnlinePartySize),
      depositPerGuest: centsToDollars(policy.depositPerGuestCents),
      depositPartyThreshold: num(policy.depositPartyThreshold),
      freeCancelHours: num(policy.freeCancelHours),
      graceMinutes: num(policy.graceMinutes),
    },
    areas,
    slots,
    anyAvailable: data.anyAvailable === true,
    waitlistOffered: data.waitlistOffered === true,
  };
}

/**
 * Deposit the server will require before a slot is chosen, from the
 * availability policy + area flag. Exact per-slot deposit comes from
 * the chosen slot; this only drives the step-1 banner.
 */
export function policyDeposit(
  availability: Availability,
  areaName: string,
  guests: number,
): number {
  const slug = areaSlug(areaName);
  const area = availability.areas.find((a) => a.slug === slug || a.name === areaName);
  const required =
    guests >= availability.policy.depositPartyThreshold || area?.requiresDeposit === true;
  return required ? availability.policy.depositPerGuest * guests : 0;
}

export interface AvailabilityRequest {
  date: string;
  partySize: number;
  /** Area display name; slugified for the DTO. Omit for all areas. */
  area?: string;
}

/**
 * Fetch live availability. Returns null in demo mode (caller keeps the
 * labelled sample slots); throws ApiError with the exact backend
 * message when a backend is configured and the call fails.
 */
export async function fetchAvailability(
  request: AvailabilityRequest,
): Promise<Availability | null> {
  if (!isBackendConfigured()) return null;
  const slug = request.area ? areaSlug(request.area) : undefined;
  interface AvailabilityPayload {
    date: string;
    partySize: number;
    areaSlug?: string;
  }
  const payload: AvailabilityPayload = {
    date: request.date,
    partySize: request.partySize,
    ...(slug ? { areaSlug: slug } : {}),
  };
  const { data, isSample } = await apiPost<unknown>(
    ENDPOINTS.reservationAvailability,
    payload,
    null,
  );
  if (isSample) return null;
  return mapAvailability(data, slug);
}
