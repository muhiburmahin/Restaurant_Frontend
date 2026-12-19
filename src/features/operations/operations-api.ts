import {
  adminGet, adminList, adminListPage, adminMutate, adminPath, arr, bool, dateOnly,
  dateTimeLabel, listExports, num, rec, settle, str, titleEnum,
  type ExportJobView, type Rec,
} from "./api";
import { countLabel } from "@/lib/format";

/**
 * Operations wiring: restaurant-config dining-areas / tables /
 * table-combinations, content/suppliers, dashboard/checklist,
 * audit-logs, notifications templates+logs, media, promotions,
 * content/contact-messages, exports, and feature flags (online
 * ordering via locations/:id/settings; the remaining switches persist
 * in the dashboard.controls site setting — the backend has no
 * dedicated flag endpoints for them).
 *
 * Waitlist admin actions and events admin have no controls on this
 * page (no waitlist/events tab in the current UI), so they are not
 * called from here. Consent records likewise have no backend list
 * endpoint; configured mode shows an empty list plus a note.
 */

export interface AreaView { id: string; name: string; note: string; capacity: number }
/** Dining-table floor status as labelled in the UI. */
export type TableStatus =
  | "Available" | "Occupied" | "Reserved" | "Out of service";
export interface TableView {
  id: string; label: string; area: string; areaId: string;
  capacity: number; status: TableStatus; note?: string;
}
export interface CombinationView { id: string; name: string; note: string }
export interface SupplierView {
  id: string; name: string; category: string; contact: string;
  email: string; phone: string; terms: string;
}
export interface CheckView { id: string; list: "opening" | "closing"; label: string; done: boolean }
export interface AuditView { id: string; time: string; actor: string; action: string; entity: string }
export interface TemplateView {
  id: string; name: string; channel: "SMS" | "Email"; trigger: string;
  subject?: string; body: string;
}
export interface NotifLogView {
  id: string; time: string; template: string; recipient: string;
  channel: "SMS" | "Email"; status: "Delivered" | "Queued" | "Failed";
}
export interface MediaView { id: string; src: string; alt: string; caption: string; category: string }
export interface PromoView {
  id: string; code: string; percent: number; expires: string; uses: number; active: boolean;
}
export interface MessageView {
  id: string; received: string; name: string; topic: string; excerpt: string; status: string;
}

export function mapArea(raw: unknown): AreaView {
  const a = rec(raw);
  const bits = [countLabel(num(a.capacity), "seat")];
  if (bool(a.requiresDeposit)) bits.push("deposit required");
  if (!bool(a.isActive)) bits.push("inactive");
  return { id: str(a.id), name: str(a.name), note: bits.join(" · "), capacity: num(a.capacity) };
}

export function mapTable(raw: unknown, areaName: (areaId: string) => string): TableView {
  const t = rec(raw);
  return {
    id: str(t.id),
    label: str(t.label),
    area: areaName(str(t.areaId)),
    areaId: str(t.areaId),
    capacity: num(t.seats),
    // Backend tables only carry isActive; Occupied/Reserved are live
    // floor states with no admin endpoint.
    status: bool(t.isActive) ? "Available" : "Out of service",
    note: bool(t.isCombinable) ? "Combinable" : undefined,
  };
}

export function mapCombination(raw: unknown): CombinationView {
  const c = rec(raw);
  const members = arr(c.members)
    .map((m) => str(rec(m).label) || str(rec(rec(m).table).label))
    .filter(Boolean);
  return {
    id: str(c.id),
    name: members.length ? members.join(" + ") : str(c.name),
    note: `Joins for parties of ${num(c.minParty)}–${num(c.maxParty)}${bool(c.isActive) ? "" : " (inactive)"}.`,
  };
}

export function mapSupplier(raw: unknown): SupplierView {
  const s = rec(raw);
  return {
    id: str(s.id),
    name: str(s.name),
    category: str(s.kind) || "—",
    // Backend suppliers are public-content rows (name/kind/distance);
    // contact person, email and phone have no fields there.
    contact: "—",
    email: "—",
    phone: "—",
    terms: str(s.distanceLabel) || "—",
  };
}

export function mapCheck(raw: unknown): CheckView {
  const c = rec(raw);
  return {
    id: str(c.id),
    list: str(c.phase) === "CLOSING" ? "closing" : "opening",
    label: str(c.label),
    done: bool(c.doneToday),
  };
}

export function mapAudit(raw: unknown): AuditView {
  const a = rec(raw);
  const actor = rec(a.actor);
  const name = [str(actor.firstName), str(actor.lastName)].filter(Boolean).join(" ")
    || str(actor.email) || str(a.actorId) || "System";
  return {
    id: str(a.id),
    time: dateTimeLabel(a.createdAt),
    actor: name,
    action: titleEnum(a.action),
    entity: [titleEnum(a.entityType), str(a.entityId).slice(0, 8)].filter(Boolean).join(" · "),
  };
}

export function mapTemplate(raw: unknown): TemplateView {
  const t = rec(raw);
  const key = str(t.key);
  return {
    id: str(t.id),
    name: titleEnum(key.replace(/\./g, "_")),
    channel: str(t.channel) === "SMS" ? "SMS" : "Email",
    trigger: key,
    subject: str(t.subject) || undefined,
    body: str(t.body),
  };
}

export function mapNotifLog(raw: unknown): NotifLogView {
  const l = rec(raw);
  const status = str(l.status).toUpperCase();
  return {
    id: str(l.id),
    time: dateTimeLabel(l.sentAt || l.createdAt),
    template: titleEnum(str(l.templateKey).replace(/\./g, "_")),
    recipient: str(l.toAddress) || "—",
    channel: str(l.channel) === "SMS" ? "SMS" : "Email",
    status: status.includes("FAIL") || status.includes("ERROR") ? "Failed"
      : status.includes("SENT") || status.includes("DELIVER") ? "Delivered" : "Queued",
  };
}

export function mapMedia(raw: unknown): MediaView {
  const m = rec(raw);
  return {
    id: str(m.id),
    src: str(m.publicUrl) || str(m.url),
    alt: str(m.altText) || str(m.fileName),
    caption: str(m.fileName) || "Upload",
    category: str(m.mimeType) || "Image",
  };
}

export function mapPromo(raw: unknown): PromoView {
  const p = rec(raw);
  return {
    id: str(p.id),
    code: str(p.code),
    percent: num(p.percentOff),
    expires: dateOnly(p.endsAt) || "9999-12-31",
    uses: num(p.usedCount),
    active: bool(p.isActive),
  };
}

export function mapMessage(raw: unknown): MessageView {
  const m = rec(raw);
  const status = str(m.status);
  return {
    id: str(m.id),
    received: dateTimeLabel(m.createdAt),
    name: str(m.name) || str(m.email) || "Guest",
    topic: titleEnum(m.topic),
    excerpt: [str(m.subject), str(m.message)].filter(Boolean).join(" — "),
    status: status === "NEW" ? "New" : status === "REPLIED" ? "Replied" : titleEnum(status),
  };
}

export interface OperationsData {
  areas: AreaView[];
  tables: TableView[];
  combinations: CombinationView[];
  suppliers: SupplierView[];
  checks: CheckView[];
  audit: AuditView[];
  templates: TemplateView[];
  notifLogs: NotifLogView[];
  media: MediaView[];
  promos: PromoView[];
  messages: MessageView[];
  exports: ExportJobView[];
  /** Backend totals for the capped (limit=100) lists above. */
  totals: {
    areas: number; tables: number; combinations: number; suppliers: number;
    audit: number; templates: number; notifLogs: number; media: number;
    promos: number; messages: number; exports: number;
  };
  /** flag id -> on, for switches with a backend home */
  flags: Partial<Record<FeatureFlagId, boolean>>;
  locationId: string | null;
  locationSettingsVersion: number | null;
  controlsSetting: Rec | null;
  errors: string[];
}

/** Feature-flag switches shown on the operations page. */
export type FeatureFlagId =
  | "online-ordering" | "waitlist-sms" | "loyalty" | "gift-cards" | "owner-roi";
const FEATURE_FLAG_IDS: readonly FeatureFlagId[] = [
  "online-ordering", "waitlist-sms", "loyalty", "gift-cards", "owner-roi",
];
const isFeatureFlagId = (v: string): v is FeatureFlagId =>
  FEATURE_FLAG_IDS.some((id) => id === v);

export async function loadOperations(): Promise<OperationsData> {
  const { data, errors } = await settle({
    "Dining areas": () => adminListPage(adminPath("/restaurant-config/dining-areas")),
    Tables: () => adminListPage(adminPath("/restaurant-config/tables")),
    "Table combinations": () => adminListPage(adminPath("/restaurant-config/table-combinations")),
    Suppliers: () => adminListPage(adminPath("/content/suppliers")),
    Checklist: () => adminGet<Rec>(adminPath("/dashboard/checklist"), {}),
    "Audit log": () => adminListPage(adminPath("/audit-logs")),
    Templates: () => adminListPage(adminPath("/notifications/templates")),
    "Notification logs": () => adminListPage(adminPath("/notifications/logs")),
    Media: () => adminListPage(adminPath("/media")),
    Promotions: () => adminListPage(adminPath("/promotions")),
    Messages: () => adminListPage(adminPath("/content/contact-messages")),
    Exports: () => listExports(),
    Locations: () => adminList(adminPath("/restaurant-config/locations")),
    "Dashboard controls": () => adminGet<Rec>(
      adminPath("/restaurant-config/settings/dashboard.controls"), {}),
  });

  const areas = (data["Dining areas"]?.items ?? []).map(mapArea);
  const areaName = (id: string) => areas.find((a) => a.id === id)?.name ?? "—";
  const location = (data.Locations ?? []).find((l) => bool(l.isFlagship)) ?? (data.Locations ?? [])[0];
  const controls = data["Dashboard controls"] && Object.keys(data["Dashboard controls"]).length
    ? data["Dashboard controls"] : null;
  const controlsValue = rec(controls?.value);
  const storedFlags = rec(controlsValue.flags);

  const flags: Partial<Record<FeatureFlagId, boolean>> = {};
  for (const [k, v] of Object.entries(storedFlags)) {
    if (isFeatureFlagId(k) && typeof v === "boolean") flags[k] = v;
  }
  let version: number | null = null;
  if (location) {
    try {
      const settings = await adminGet<Rec>(
        adminPath(`/restaurant-config/locations/${encodeURIComponent(str(location.id))}/settings`), {});
      if (typeof settings.orderingEnabled === "boolean") {
        flags["online-ordering"] = settings.orderingEnabled;
      }
      version = settings.version === undefined ? null : num(settings.version);
    } catch (e) {
      errors.push(`Location settings: ${e instanceof Error ? e.message : "failed to load"}`);
    }
  }
  errors.push("Consent records: no backend list endpoint — nothing to show when connected.");

  return {
    areas,
    tables: (data.Tables?.items ?? []).map((t) => mapTable(t, areaName)),
    combinations: (data["Table combinations"]?.items ?? []).map(mapCombination),
    suppliers: (data.Suppliers?.items ?? []).map(mapSupplier),
    checks: arr(rec(data.Checklist).items).map(mapCheck),
    audit: (data["Audit log"]?.items ?? []).map(mapAudit),
    templates: (data.Templates?.items ?? []).map(mapTemplate),
    notifLogs: (data["Notification logs"]?.items ?? []).map(mapNotifLog),
    media: (data.Media?.items ?? []).map(mapMedia),
    promos: (data.Promotions?.items ?? []).map(mapPromo),
    messages: (data.Messages?.items ?? []).map(mapMessage),
    exports: data.Exports?.items ?? [],
    totals: {
      areas: data["Dining areas"]?.total ?? areas.length,
      tables: data.Tables?.total ?? (data.Tables?.items.length ?? 0),
      combinations: data["Table combinations"]?.total
        ?? (data["Table combinations"]?.items.length ?? 0),
      suppliers: data.Suppliers?.total ?? (data.Suppliers?.items.length ?? 0),
      audit: data["Audit log"]?.total ?? (data["Audit log"]?.items.length ?? 0),
      templates: data.Templates?.total ?? (data.Templates?.items.length ?? 0),
      notifLogs: data["Notification logs"]?.total
        ?? (data["Notification logs"]?.items.length ?? 0),
      media: data.Media?.total ?? (data.Media?.items.length ?? 0),
      promos: data.Promotions?.total ?? (data.Promotions?.items.length ?? 0),
      messages: data.Messages?.total ?? (data.Messages?.items.length ?? 0),
      exports: data.Exports?.total ?? (data.Exports?.items.length ?? 0),
    },
    flags,
    locationId: location ? str(location.id) : null,
    locationSettingsVersion: version,
    controlsSetting: controls,
    errors,
  };
}

/* ------------------------- load-more page fetchers ------------------------ */
/* Same endpoints/params as loadOperations page 1, only ?page changes.
   Bounded physical config (areas/tables/combinations) stays capped. */

const pageOf = async <T,>(
  path: string, page: number, map: (raw: unknown) => T,
): Promise<{ items: T[]; total: number }> => {
  const r = await adminListPage(adminPath(path), 100, page);
  return { items: r.items.map(map), total: r.total };
};
export const fetchAuditPage = (page: number) => pageOf("/audit-logs", page, mapAudit);
export const fetchNotifLogsPage = (page: number) =>
  pageOf("/notifications/logs", page, mapNotifLog);
export const fetchMediaPage = (page: number) => pageOf("/media", page, mapMedia);
export const fetchMessagesPage = (page: number) =>
  pageOf("/content/contact-messages", page, mapMessage);
export const fetchPromosPage = (page: number) => pageOf("/promotions", page, mapPromo);
export const fetchSuppliersPage = (page: number) =>
  pageOf("/content/suppliers", page, mapSupplier);
export const fetchTemplatesPage = (page: number) =>
  pageOf("/notifications/templates", page, mapTemplate);
export const fetchExportsPage = (page: number) => listExports(page);

/* ------------------------------ mutations ------------------------------ */

export const createTable = (areaId: string, label: string, seats: number, isActive: boolean) =>
  adminMutate("POST", adminPath("/restaurant-config/tables"),
    { areaId, label, seats, isActive });

export const setTableActive = (id: string, isActive: boolean) =>
  adminMutate("PATCH", adminPath(`/restaurant-config/tables/${encodeURIComponent(id)}`),
    { isActive });

export const createSupplier = (name: string, kind: string, terms: string) =>
  adminMutate("POST", adminPath("/content/suppliers"),
    { name, kind, distanceLabel: terms, isPublished: true });

export const createCheckItem = (label: string, list: "opening" | "closing") =>
  adminMutate("POST", adminPath("/dashboard/checklist"),
    { label, phase: list === "closing" ? "CLOSING" : "OPENING" });

export const setCheckDone = (id: string, done: boolean) =>
  adminMutate("PATCH", adminPath(`/dashboard/checklist/${encodeURIComponent(id)}`), { done });

export const updateTemplate = (id: string, subject: string | undefined, body: string) =>
  adminMutate("PATCH", adminPath(`/notifications/templates/${encodeURIComponent(id)}`),
    subject === undefined ? { body } : { subject, body });

export const createPromo = (code: string, percent: number, expires: string) =>
  adminMutate("POST", adminPath("/promotions"), {
    code, type: "PERCENT", percentOff: percent,
    endsAt: `${expires}T23:59:59.000Z`, isActive: true,
  });

export const setPromoActive = (id: string, isActive: boolean) =>
  adminMutate("PATCH", adminPath(`/promotions/${encodeURIComponent(id)}`), { isActive });

/** Persist a feature-flag switch; returns updated version/setting. */
export async function saveFlag(
  flagId: FeatureFlagId,
  on: boolean,
  ctx: {
    locationId: string | null;
    locationSettingsVersion: number | null;
    controlsSetting: Rec | null;
    flags: Partial<Record<FeatureFlagId, boolean>>;
  },
): Promise<{ locationSettingsVersion: number | null; controlsSetting: Rec | null }> {
  if (flagId === "online-ordering" && ctx.locationId) {
    const settings = await adminMutate(
      "PUT",
      adminPath(`/restaurant-config/locations/${encodeURIComponent(ctx.locationId)}/settings`),
      {
        orderingEnabled: on,
        ...(ctx.locationSettingsVersion !== null
          ? { version: ctx.locationSettingsVersion } : {}),
      },
    );
    return {
      locationSettingsVersion: settings.version === undefined
        ? ctx.locationSettingsVersion : num(settings.version),
      controlsSetting: ctx.controlsSetting,
    };
  }
  const existing = rec(ctx.controlsSetting?.value);
  const value = { ...existing, flags: { ...ctx.flags, [flagId]: on } };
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
  return {
    locationSettingsVersion: ctx.locationSettingsVersion,
    controlsSetting: Object.keys(saved).length ? saved : { ...ctx.controlsSetting, value },
  };
}
