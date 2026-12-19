import {
  adminGet, adminList, adminMutate, adminPath, bool, cents, num, rec,
  settle, str, toCents, type Rec,
} from "./api";
import { formatAddress } from "@/lib/format";

/**
 * Settings wiring: restaurant-config profile (name/phone/email),
 * locations (address), hours, reservation + cancellation policies,
 * tax, locations/:id/settings (ordering/reservations switches, tip
 * presets, commission/card-fee assumptions) and the
 * notifications.config site setting for the notification toggles.
 * Staff-role matrix and demo-data reset have no backend endpoints in
 * this scope; the settings page reports that honestly instead of
 * faking a save.
 */

export type SettingVal = string | boolean;
export const DAYS = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
] as const;
export type SettingsDay = (typeof DAYS)[number];

/**
 * Exact settings form shape (dashboard Settings page). Numeric fields
 * stay strings in the form (inputs + validation messages); booleans are
 * the toggles. No loose Record<string, SettingVal>: a typo'd key is a
 * compile error, and load/save below read/write only these keys.
 */
export type SettingsValues =
  { [D in SettingsDay as `hours-${D}-closed`]: boolean }
  & { [D in SettingsDay as `hours-${D}-open` | `hours-${D}-close`]: string }
  & {
    depositPerGuest: string; depositThreshold: string;
    cancellationHours: string; bookingWindowDays: string; maxParty: string;
    orderingOn: boolean; reservationsOn: boolean;
    taxRate: string; tipPresets: string;
    commissionRate: string; cardFeeRate: string;
    notifyBookingSms: boolean; notifyBookingEmail: boolean;
    notifyOrderReady: boolean; notifyEnquiry: boolean;
    notifyReview: boolean; notifySoldOut: boolean;
    locationName: string; locationAddress: string;
    locationPhone: string; locationEmail: string;
    theme: string;
  };
/** Keys whose form value is text (inputs), resp. a toggle. */
export type StringSettingKey = {
  [K in keyof SettingsValues]: SettingsValues[K] extends string ? K : never;
}[keyof SettingsValues];
export type BooleanSettingKey = {
  [K in keyof SettingsValues]: SettingsValues[K] extends boolean ? K : never;
}[keyof SettingsValues];
/** JS dayOfWeek: 0=Sunday … 6=Saturday, indexed by DAYS order. */
const DAY_OF_WEEK = [1, 2, 3, 4, 5, 6, 0];

/** "5:00 PM" / "17:00" -> "17:00" (backend HH:MM), null if unparseable. */
export function to24h(value: string): string | null {
  const v = value.trim();
  const m12 = /^(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)$/i.exec(v);
  if (m12) {
    let h = Number(m12[1]) % 12;
    if (/pm/i.test(m12[3])) h += 12;
    return `${String(h).padStart(2, "0")}:${m12[2] ?? "00"}`;
  }
  const m24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v);
  if (m24) return `${m24[1].padStart(2, "0")}:${m24[2]}`;
  return null;
}

/** "17:00" -> "5:00 PM" for the settings inputs. */
export function to12h(value: unknown): string {
  const t = to24h(str(value));
  if (!t) return str(value);
  const [hRaw, min] = t.split(":").map(Number);
  const suffix = hRaw >= 12 ? "PM" : "AM";
  const h = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h}:${String(min).padStart(2, "0")} ${suffix}`;
}

export interface SettingsContext {
  locationId: string | null;
  locationSettingsVersion: number | null;
  reservationPolicyId: string | null;
  cancellationPolicyId: string | null;
  taxId: string | null;
  notificationsSetting: Rec | null;
  controlsSetting: Rec | null;
}

export interface SettingsLoad {
  values: SettingsValues;
  ctx: SettingsContext;
  errors: string[];
}

const NOTIFY_KEYS = [
  "notifyBookingSms", "notifyBookingEmail", "notifyOrderReady",
  "notifyEnquiry", "notifyReview", "notifySoldOut",
] as const;

export async function loadSettings(
  initial: SettingsValues,
): Promise<SettingsLoad> {
  const { data, errors } = await settle({
    Profile: () => adminGet<Rec>(adminPath("/restaurant-config/profile"), {}),
    Locations: () => adminList(adminPath("/restaurant-config/locations")),
    Hours: () => adminList(adminPath("/restaurant-config/hours")),
    "Reservation policies": () => adminList(adminPath("/restaurant-config/reservation-policies")),
    "Cancellation policies": () => adminList(adminPath("/restaurant-config/cancellation-policies")),
    Tax: () => adminList(adminPath("/restaurant-config/tax")),
    Notifications: () => adminGet<Rec>(
      adminPath("/restaurant-config/settings/notifications.config"), {}),
    "Dashboard controls": () => adminGet<Rec>(
      adminPath("/restaurant-config/settings/dashboard.controls"), {}),
  });

  const values: SettingsValues = { ...initial };
  const profile = rec(data.Profile);
  const location = (data.Locations ?? []).find((l) => bool(l.isFlagship))
    ?? (data.Locations ?? [])[0];
  const reservation = (data["Reservation policies"] ?? [])
    .find((p) => bool(p.isActive)) ?? (data["Reservation policies"] ?? [])[0];
  const cancellation = (data["Cancellation policies"] ?? [])
    .find((p) => bool(p.isActive)) ?? (data["Cancellation policies"] ?? [])[0];
  const tax = (data.Tax ?? []).find((t) => bool(t.isActive)) ?? (data.Tax ?? [])[0];
  const notifications = data.Notifications && Object.keys(data.Notifications).length
    ? data.Notifications : null;
  const controls = data["Dashboard controls"] && Object.keys(data["Dashboard controls"]).length
    ? data["Dashboard controls"] : null;

  if (profile.name) values.locationName = str(profile.name);
  if (profile.email) values.locationEmail = str(profile.email);
  if (profile.phone) values.locationPhone = str(profile.phone);
  if (location) {
    const address = formatAddress([str(location.addressLine1),
      str(location.addressLine2), str(location.city),
      [str(location.state), str(location.postalCode)].filter(Boolean).join(" ")]);
    if (address) values.locationAddress = address;
    if (!profile.name && location.name) values.locationName = str(location.name);
    if (location.phone) values.locationPhone = str(location.phone);
    if (location.email) values.locationEmail = str(location.email);
  }

  for (const row of data.Hours ?? []) {
    const idx = DAY_OF_WEEK.indexOf(num(row.dayOfWeek));
    if (idx < 0) continue;
    const day = DAYS[idx];
    if (!day) continue;
    values[`hours-${day}-closed`] = bool(row.isClosed);
    values[`hours-${day}-open`] = bool(row.isClosed) ? "" : to12h(row.venueOpen);
    values[`hours-${day}-close`] = bool(row.isClosed) ? "" : to12h(row.venueClose);
  }

  if (reservation) {
    values.depositPerGuest = String(cents(reservation.depositPerGuestCents));
    values.depositThreshold = String(num(reservation.depositPartyThreshold));
    values.bookingWindowDays = String(num(reservation.bookingWindowDays));
    values.maxParty = String(num(reservation.maxOnlinePartySize));
  }
  if (cancellation) values.cancellationHours = String(num(cancellation.freeCancelHours));
  if (tax) values.taxRate = String(num(tax.rateMilliPercent) / 1000);

  const notifyValue = rec(notifications?.value);
  for (const key of NOTIFY_KEYS) {
    const v = notifyValue[key];
    if (typeof v === "boolean") values[key] = v;
  }

  let version: number | null = null;
  if (location) {
    try {
      const settings = await adminGet<Rec>(
        adminPath(`/restaurant-config/locations/${encodeURIComponent(str(location.id))}/settings`), {});
      if (typeof settings.orderingEnabled === "boolean") values.orderingOn = settings.orderingEnabled;
      if (typeof settings.reservationsEnabled === "boolean") {
        values.reservationsOn = settings.reservationsEnabled;
      }
      if (Array.isArray(settings.tipOptionsPercent)) {
        values.tipPresets = settings.tipOptionsPercent.join(", ");
      }
      if (settings.commissionRatePercent !== undefined) {
        values.commissionRate = String(num(settings.commissionRatePercent));
      }
      if (settings.cardFeePercent !== undefined) {
        values.cardFeeRate = String(num(settings.cardFeePercent));
      }
      version = settings.version === undefined ? null : num(settings.version);
    } catch (e) {
      errors.push(`Location settings: ${e instanceof Error ? e.message : "failed to load"}`);
    }
  }

  return {
    values,
    ctx: {
      locationId: location ? str(location.id) : null,
      locationSettingsVersion: version,
      reservationPolicyId: reservation ? str(reservation.id) : null,
      cancellationPolicyId: cancellation ? str(cancellation.id) : null,
      taxId: tax ? str(tax.id) : null,
      notificationsSetting: notifications,
      controlsSetting: controls,
    },
    errors,
  };
}

export async function saveSettings(
  values: SettingsValues,
  ctx: SettingsContext,
): Promise<SettingsContext> {
  const next: SettingsContext = { ...ctx };
  const s = (k: StringSettingKey): string => values[k];
  const n = (k: StringSettingKey): number => Number(s(k));
  const b = (k: BooleanSettingKey): boolean => values[k];
  const loc = ctx.locationId ? { locationId: ctx.locationId } : {};

  // Hours (venue times; kitchen mirrors venue — UI edits venue only).
  await adminMutate("PUT", adminPath("/restaurant-config/hours"), {
    ...loc,
    days: DAYS.map((day, i) => {
      const closed = b(`hours-${day}-closed`);
      const open = closed ? null : to24h(s(`hours-${day}-open`));
      const close = closed ? null : to24h(s(`hours-${day}-close`));
      return {
        dayOfWeek: DAY_OF_WEEK[i], isClosed: closed,
        venueOpen: open, venueClose: close,
        kitchenOpen: open, kitchenClose: close,
      };
    }),
  });

  // Booking policies.
  const reservationBody = {
    depositPerGuestCents: toCents(n("depositPerGuest")),
    depositPartyThreshold: Math.round(n("depositThreshold")),
    bookingWindowDays: Math.round(n("bookingWindowDays")),
    maxOnlinePartySize: Math.round(n("maxParty")),
  };
  if (ctx.reservationPolicyId) {
    await adminMutate("PATCH",
      adminPath(`/restaurant-config/reservation-policies/${encodeURIComponent(ctx.reservationPolicyId)}`),
      reservationBody);
  } else {
    const created = await adminMutate("POST",
      adminPath("/restaurant-config/reservation-policies"),
      { ...loc, ...reservationBody, isActive: true });
    next.reservationPolicyId = str(created.id) || null;
  }
  const cancellationBody = { freeCancelHours: Math.round(n("cancellationHours")) };
  if (ctx.cancellationPolicyId) {
    await adminMutate("PATCH",
      adminPath(`/restaurant-config/cancellation-policies/${encodeURIComponent(ctx.cancellationPolicyId)}`),
      cancellationBody);
  } else {
    const created = await adminMutate("POST",
      adminPath("/restaurant-config/cancellation-policies"),
      { ...loc, ...cancellationBody, isActive: true });
    next.cancellationPolicyId = str(created.id) || null;
  }

  // Tax.
  const rateMilliPercent = Math.round(n("taxRate") * 1000);
  if (ctx.taxId) {
    await adminMutate("PATCH",
      adminPath(`/restaurant-config/tax/${encodeURIComponent(ctx.taxId)}`),
      { rateMilliPercent });
  } else {
    const created = await adminMutate("POST", adminPath("/restaurant-config/tax"),
      { ...loc, name: "Sales tax", rateMilliPercent, isActive: true });
    next.taxId = str(created.id) || null;
  }

  // Ordering switches + assumptions on the location settings row.
  if (ctx.locationId) {
    const settings = await adminMutate(
      "PUT",
      adminPath(`/restaurant-config/locations/${encodeURIComponent(ctx.locationId)}/settings`),
      {
        orderingEnabled: b("orderingOn"),
        reservationsEnabled: b("reservationsOn"),
        tipOptionsPercent: s("tipPresets").split(",")
          .map((t) => Math.round(Number(t.trim()))).filter((t) => Number.isFinite(t)),
        commissionRatePercent: n("commissionRate"),
        cardFeePercent: n("cardFeeRate"),
        ...(ctx.locationSettingsVersion !== null
          ? { version: ctx.locationSettingsVersion } : {}),
      },
    );
    if (settings.version !== undefined) next.locationSettingsVersion = num(settings.version);

    // Location identity fields (address is one UI line; backend splits
    // it — keep the whole line in addressLine1 rather than guessing).
    await adminMutate("PATCH",
      adminPath(`/restaurant-config/locations/${encodeURIComponent(ctx.locationId)}`),
      {
        name: s("locationName").trim(),
        addressLine1: s("locationAddress").trim(),
        phone: s("locationPhone").trim(),
        email: s("locationEmail").trim(),
      });
  }

  // Profile identity.
  await adminMutate("PUT", adminPath("/restaurant-config/profile"), {
    name: s("locationName").trim(),
    email: s("locationEmail").trim(),
    phone: s("locationPhone").trim(),
  });

  // Notification toggles merge into notifications.config.
  const existing = rec(ctx.notificationsSetting?.value);
  const notifyValue: Rec = { ...existing };
  for (const key of NOTIFY_KEYS) notifyValue[key] = b(key);
  const savedNotify = ctx.notificationsSetting
    ? await adminMutate("PATCH",
        adminPath("/restaurant-config/settings/notifications.config"),
        {
          value: notifyValue,
          ...(ctx.notificationsSetting.version !== undefined
            ? { version: num(ctx.notificationsSetting.version) } : {}),
        })
    : await adminMutate("POST", adminPath("/restaurant-config/settings"), {
        key: "notifications.config", group: "notifications",
        label: "Notification settings", value: notifyValue, isPublic: false,
      });
  next.notificationsSetting = Object.keys(savedNotify).length
    ? savedNotify : { ...ctx.notificationsSetting, value: notifyValue };

  return next;
}

/** Pause guest site = ordering paused + reservations closed (controls). */
export async function pauseGuestSite(ctx: SettingsContext): Promise<SettingsContext> {
  const existing = rec(ctx.controlsSetting?.value);
  const value = { ...existing, orderingPaused: true, reservationsOpen: false };
  const saved = ctx.controlsSetting
    ? await adminMutate("PATCH",
        adminPath("/restaurant-config/settings/dashboard.controls"),
        {
          value,
          ...(ctx.controlsSetting.version !== undefined
            ? { version: num(ctx.controlsSetting.version) } : {}),
        })
    : await adminMutate("POST", adminPath("/restaurant-config/settings"), {
        key: "dashboard.controls", group: "dashboard",
        label: "Owner controls", value, isPublic: false,
      });
  if (ctx.locationId) {
    const settings = await adminMutate(
      "PUT",
      adminPath(`/restaurant-config/locations/${encodeURIComponent(ctx.locationId)}/settings`),
      {
        orderingPaused: true,
        ...(ctx.locationSettingsVersion !== null
          ? { version: ctx.locationSettingsVersion } : {}),
      },
    );
    return {
      ...ctx,
      controlsSetting: Object.keys(saved).length ? saved : { ...ctx.controlsSetting, value },
      locationSettingsVersion: settings.version === undefined
        ? ctx.locationSettingsVersion : num(settings.version),
    };
  }
  return {
    ...ctx,
    controlsSetting: Object.keys(saved).length ? saved : { ...ctx.controlsSetting, value },
  };
}
