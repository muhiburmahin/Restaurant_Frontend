import { apiRequest, type ApiResult } from "@/lib/api/client";
import type { Customer, Dish } from "@/lib/types";
import { lookup } from "@/features/operations/api";
import { formatInstantDateTimeLabel, formatNumber, moneyExact } from "@/lib/format";

/**
 * Dashboard manage API (menu / customers / staff / content) — wired to the
 * NestJS backend (apps/api src/modules/{menu,customers,staff,public-content}).
 *
 * Demo mode (no NEXT_PUBLIC_API_BASE_URL): apiRequest returns the labelled
 * sample fallback and never fetches. Configured mode: real data, real
 * ApiError (400/401/403/409/5xx) thrown to the caller — sample success is
 * never faked. Money crosses the wire as integer cents; view models stay
 * in dollars. Lists are { items, meta } with ?page&limit (limit <= 100).
 */

const V1 = "/api/v1";
const enc = encodeURIComponent;
export interface Page<T> { items: T[]; meta?: { page: number; limit: number; total: number; totalPages?: number } }
const pageOf = <T,>(items: T[]): Page<T> => ({ items, meta: { page: 1, limit: items.length, total: items.length } });
const list = <T,>(path: string, fallbackItems: T[]) =>
  apiRequest<Page<T>>("GET", `${V1}${path}`, undefined, pageOf(fallbackItems), { auth: true });
/** Load-more: page 1 keeps the exact historical URL; later pages add
 *  &page=N to the same limit/sort/filter params (backend ?page&limit). */
const pageQ = (page: number) => (page > 1 ? `&page=${page}` : "");

/** Array result that also carries the backend list total, so a capped
 *  (limit=100) list can show "Showing first 100 of N" instead of
 *  silently truncating. Demo total = fallback length (never truncated). */
export interface PagedResult<T> extends ApiResult<T[]> { total: number }
const pageTotal = <T,>(r: ApiResult<Page<T>>, shown: number): number =>
  r.data.meta?.total ?? shown;

/**
 * Mutation/read whose demo fallback is the caller's sample view model,
 * not a backend record: sample mode carries no data, configured mode
 * must carry the record. This replaces passing a null fallback cast to
 * the record type — an empty configured response is an explicit error
 * instead of a null dereference in the mapper.
 */
type SampleOr<T> =
  | { isSample: true; data: null }
  | { isSample: false; data: T };
async function backendRecord<T>(
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown,
): Promise<SampleOr<T>> {
  const r = await apiRequest<T | null>(method, path, body, null, { auth: true });
  if (r.isSample) return { isSample: true, data: null };
  if (r.data === null) {
    throw new Error("The backend returned an empty response — nothing was saved.");
  }
  return { isSample: false, data: r.data };
}

/* ================================ MENU ================================ */

export interface MenuCategoryRow { id: string; slug: string; name: string; description: string | null; sortOrder: number; isActive: boolean }
export interface AdminDish extends Dish {
  archived: boolean;
  categoryId: string;
  status: "LIVE" | "SOLD_OUT" | "HIDDEN" | "ARCHIVED";
  version?: number;
}

interface BackendMenuItem {
  id: string; categoryId: string; slug: string; name: string;
  description: string | null; priceCents: number; costPriceCents: number | null;
  imageUrl: string | null; imageAlt: string | null; status: AdminDish["status"];
  dietaryTags: string[]; allergens: string[]; badges: string[];
  orderableFor: string[]; prepMinutes: number; version?: number;
  category?: { id: string; name: string; slug: string };
}

/** UI allergen labels with a backend code (see note on "fish" below). */
export type AllergenLabel = "gluten" | "dairy" | "egg" | "nuts" | "shellfish" | "soy";
export type BackendAllergenCode =
  | "GLUTEN" | "DAIRY" | "EGG" | "NUTS" | "SHELLFISH" | "SOY";
export const ALLERGEN_TO_BACKEND: Record<AllergenLabel, BackendAllergenCode> = {
  gluten: "GLUTEN", dairy: "DAIRY", egg: "EGG", nuts: "NUTS", shellfish: "SHELLFISH", soy: "SOY",
  // NOTE: the UI also offers "fish"; backend ALLERGEN_CODES has no FISH,
  // so it cannot be persisted (callers surface this, never silently claim it).
};
export type DietaryLabel = "vegetarian" | "vegan" | "gluten-free";
export type BackendDietaryCode = "VEGETARIAN" | "VEGAN" | "GLUTEN_FREE";
export const DIETARY_TO_BACKEND: Record<DietaryLabel, BackendDietaryCode> = {
  vegetarian: "VEGETARIAN", vegan: "VEGAN", "gluten-free": "GLUTEN_FREE",
};
type BackendBadge = "NEW" | "POPULAR" | "CHEFS_PICK" | "SIGNATURE";
const BADGE_LABEL: Record<BackendBadge, string> = {
  NEW: "New", POPULAR: "Popular", CHEFS_PICK: "Chef's pick", SIGNATURE: "Signature",
};

export function mapMenuItem(b: BackendMenuItem): AdminDish {
  return {
    id: b.id, slug: b.slug, name: b.name, description: b.description ?? "",
    price: b.priceCents / 100,
    costPrice: b.costPriceCents == null ? undefined : b.costPriceCents / 100,
    imageUrl: b.imageUrl, imageAlt: b.imageAlt ?? "",
    category: b.categoryId, categoryId: b.categoryId,
    dietary: (b.dietaryTags ?? []).map((t) => t.toLowerCase().replace(/_/g, "-")),
    allergens: (b.allergens ?? []).map((a) => a.toLowerCase()),
    badges: (b.badges ?? []).map((x) => lookup(BADGE_LABEL, x) ?? x),
    isSoldOut: b.status === "SOLD_OUT", archived: b.status === "ARCHIVED", status: b.status,
    orderableFor: (b.orderableFor ?? []).map((o) => o.toLowerCase()),
    prepMinutes: b.prepMinutes, version: b.version,
  };
}

export interface DishInput {
  name: string; description: string; price: number; costPrice?: number;
  categoryId: string; allergens: string[]; dietary: string[]; prepMinutes: number;
}
export interface DishPayload {
  categoryId: string; name: string; description?: string;
  priceCents: number; costPriceCents: number | null; prepMinutes: number;
}
/** Strict-DTO payload: cents, enum codes, blank optionals omitted. */
export function dishPayload(input: DishInput): DishPayload {
  return {
    categoryId: input.categoryId,
    name: input.name.trim(),
    ...(input.description.trim() ? { description: input.description.trim() } : {}),
    priceCents: Math.round(input.price * 100),
    costPriceCents: input.costPrice == null ? null : Math.round(input.costPrice * 100),
    prepMinutes: input.prepMinutes,
  };
}
export const allergenCodes = (labels: readonly string[]): BackendAllergenCode[] =>
  labels.flatMap((a) => {
    const code = lookup(ALLERGEN_TO_BACKEND, a);
    return code ? [code] : [];
  });
export const dietaryCodes = (labels: readonly string[]): BackendDietaryCode[] =>
  labels.flatMap((d) => {
    const code = lookup(DIETARY_TO_BACKEND, d);
    return code ? [code] : [];
  });

export const fetchMenuCategories = (fallback: MenuCategoryRow[], page = 1) =>
  list<MenuCategoryRow>(`/admin/menu/categories?limit=100&sort=sortOrder:asc${pageQ(page)}`, fallback);
export const createMenuCategory = (name: string, fallback: MenuCategoryRow) =>
  apiRequest<MenuCategoryRow>("POST", `${V1}/admin/menu/categories`, { name }, fallback, { auth: true });
export const updateMenuCategory = (id: string, patch: Partial<Pick<MenuCategoryRow, "name" | "description" | "sortOrder" | "isActive">>, fallback: MenuCategoryRow) =>
  apiRequest<MenuCategoryRow>("PATCH", `${V1}/admin/menu/categories/${enc(id)}`, patch, fallback, { auth: true });
export const deleteMenuCategory = (id: string) =>
  apiRequest<{ deleted: boolean }>("DELETE", `${V1}/admin/menu/categories/${enc(id)}`, undefined, { deleted: true }, { auth: true });

export async function fetchMenuItems(fallback: AdminDish[], page = 1): Promise<PagedResult<AdminDish>> {
  const r = await list<BackendMenuItem>(`/admin/menu/items?limit=100&sort=sortOrder:asc${pageQ(page)}`, []);
  if (r.isSample) return { data: fallback, isSample: true, total: fallback.length };
  const data = r.data.items.map(mapMenuItem);
  return { data, isSample: false, total: pageTotal(r, data.length) };
}

export interface TagRecord { id: string; code: string; name: string }
export const fetchAllergenRecords = () => list<TagRecord>("/admin/menu/allergens?limit=100", []);
export const fetchDietaryRecords = () => list<TagRecord>("/admin/menu/dietary-tags?limit=100", []);

/** PUT link sets need record ids; a selected code with no seeded record is
 *  an honest error, never a silent drop. */
export function linkIds(
  codes: readonly string[], records: readonly TagRecord[],
  kind: "allergen" | "dietary-tag",
): string[] {
  return codes.map((code) => {
    const rec = records.find((r) => r.code === code);
    if (!rec) throw new Error(`The backend has no ${kind} record for ${code} yet — ask an admin to seed it before saving this dish.`);
    return rec.id;
  });
}

async function putDishLinks(
  id: string, input: DishInput,
  allergens: readonly TagRecord[], dietary: readonly TagRecord[],
): Promise<void> {
  const aIds = linkIds(allergenCodes(input.allergens), allergens, "allergen");
  const dIds = linkIds(dietaryCodes(input.dietary), dietary, "dietary-tag");
  await apiRequest("PUT", `${V1}/admin/menu/items/${enc(id)}/allergens`,
    { allergens: aIds.map((allergenId) => ({ allergenId })) }, null, { auth: true });
  await apiRequest("PUT", `${V1}/admin/menu/items/${enc(id)}/dietary-tags`,
    { dietaryTagIds: dIds }, null, { auth: true });
}

export async function saveDish(
  existing: AdminDish | null, input: DishInput, fallback: AdminDish,
  allergenRecords: TagRecord[], dietaryRecords: TagRecord[],
): Promise<ApiResult<AdminDish>> {
  // Validate link records before any write so a missing seed cannot leave
  // a half-saved dish behind.
  linkIds(allergenCodes(input.allergens), allergenRecords, "allergen");
  linkIds(dietaryCodes(input.dietary), dietaryRecords, "dietary-tag");
  const r = existing
    ? await backendRecord<BackendMenuItem>("PATCH",
        `${V1}/admin/menu/items/${enc(existing.id)}`,
        { ...dishPayload(input), ...(existing.version ? { version: existing.version } : {}) })
    : await backendRecord<BackendMenuItem>("POST",
        `${V1}/admin/menu/items`, dishPayload(input));
  if (r.isSample) return { data: fallback, isSample: true };
  await putDishLinks(r.data.id, input, allergenRecords, dietaryRecords);
  const mapped = mapMenuItem(r.data);
  // Link PUTs are the allergen/dietary truth; reflect what was just saved.
  return {
    data: {
      ...mapped,
      allergens: input.allergens.filter((a) => lookup(ALLERGEN_TO_BACKEND, a)),
      dietary: input.dietary,
    },
    isSample: false,
  };
}

export async function setDishSoldOut(dish: AdminDish, soldOut: boolean): Promise<ApiResult<AdminDish>> {
  const r = await apiRequest<{ id: string; status: AdminDish["status"]; soldOut: boolean }>(
    "POST", `${V1}/admin/menu/items/${enc(dish.id)}/86`, { soldOut },
    { id: dish.id, status: soldOut ? "SOLD_OUT" : "LIVE", soldOut }, { auth: true });
  return { data: { ...dish, isSoldOut: r.data.soldOut, status: r.data.status }, isSample: r.isSample };
}

export async function patchDishPrice(dish: AdminDish, price: number): Promise<ApiResult<AdminDish>> {
  const r = await backendRecord<BackendMenuItem>("PATCH",
    `${V1}/admin/menu/items/${enc(dish.id)}`,
    { priceCents: Math.round(price * 100), ...(dish.version ? { version: dish.version } : {}) });
  if (r.isSample) return { data: { ...dish, price }, isSample: true };
  return { data: { ...mapMenuItem(r.data), allergens: dish.allergens, dietary: dish.dietary }, isSample: false };
}

export async function archiveDish(dish: AdminDish): Promise<ApiResult<AdminDish>> {
  const r = await backendRecord<BackendMenuItem>("PATCH",
    `${V1}/admin/menu/items/${enc(dish.id)}`,
    { status: "ARCHIVED", ...(dish.version ? { version: dish.version } : {}) });
  if (r.isSample) return { data: { ...dish, archived: true, status: "ARCHIVED" }, isSample: true };
  return { data: { ...mapMenuItem(r.data), allergens: dish.allergens, dietary: dish.dietary }, isSample: false };
}

export const deleteMenuItem = (id: string) =>
  apiRequest<{ deleted: boolean }>("DELETE", `${V1}/admin/menu/items/${enc(id)}`, undefined, { deleted: true }, { auth: true });
export const setDishModifierGroups = (id: string, modifierGroupIds: string[]) =>
  apiRequest("PUT", `${V1}/admin/menu/items/${enc(id)}/modifier-groups`, { modifierGroupIds }, null, { auth: true });

/* ============================= CUSTOMERS ============================= */

interface BackendCustomer {
  id: string; email: string | null; phone: string | null;
  firstName: string | null; lastName: string | null; status: string;
  profile: {
    visitCount: number; lifetimeSpendCents: number; lastVisitAt: string | null;
    tags: string[]; consentSms: boolean; consentEmail: boolean;
  } | null;
  loyaltyAccount: { pointsBalance: number; tier: string } | null;
  segments?: string[];
}
export interface AdminCustomer extends Customer { status: string; segments: string[] }

export function mapCustomer(b: BackendCustomer): AdminCustomer {
  return {
    id: b.id,
    name: [b.firstName, b.lastName].filter(Boolean).join(" ") || "Guest",
    email: b.email ?? "", phone: b.phone ?? "",
    visits: b.profile?.visitCount ?? 0,
    lifetimeSpend: (b.profile?.lifetimeSpendCents ?? 0) / 100,
    loyaltyPoints: b.loyaltyAccount?.pointsBalance ?? 0,
    lastVisit: b.profile?.lastVisitAt?.slice(0, 10) ?? "",
    consentSms: b.profile?.consentSms ?? false,
    consentEmail: b.profile?.consentEmail ?? false,
    tags: b.profile?.tags ?? [], status: b.status, segments: b.segments ?? [],
  };
}

/** Backend segment names. */
export type CustomerSegment =
  | "all" | "repeat" | "vip" | "new" | "no-show-risk" | "allergy-note";
export async function fetchCustomers(
  fallback: AdminCustomer[], segment?: CustomerSegment, page = 1,
): Promise<PagedResult<AdminCustomer>> {
  const q = segment && segment !== "all" ? `&segment=${enc(segment)}` : "";
  const r = await list<BackendCustomer>(`/admin/customers?limit=100${q}${pageQ(page)}`, []);
  if (r.isSample) return { data: fallback, isSample: true, total: fallback.length };
  const data = r.data.items.map(mapCustomer);
  return { data, isSample: false, total: pageTotal(r, data.length) };
}
export const fetchCustomerSegments = () =>
  apiRequest<{ segments: { segment: string; count: number }[] }>(
    "GET", `${V1}/admin/customers/segments`, undefined, { segments: [] }, { auth: true });

export interface CustomerTimelineEntry { date: string; label: string }
interface BackendCustomerDetail extends BackendCustomer {
  reservations?: { code: string; partySize: number; startsAt: string; status: string }[];
  orders?: { code: string; type: string; status: string; totalCents: number; placedAt: string }[];
  loyaltyAccount: (BackendCustomer["loyaltyAccount"] & {
    transactions?: { points: number; reason?: string; createdAt: string }[];
  }) | null;
}
export function mapCustomerTimeline(d: BackendCustomerDetail): CustomerTimelineEntry[] {
  const rows: CustomerTimelineEntry[] = [
    ...(d.orders ?? []).map((o) => ({
      date: o.placedAt.slice(0, 10),
      label: `Order ${o.code} — ${o.type.toLowerCase()}, ${moneyExact(o.totalCents / 100)} · ${o.status.toLowerCase()}`,
    })),
    ...(d.reservations ?? []).map((r) => ({
      date: r.startsAt.slice(0, 10),
      label: `Reservation ${r.code} — party of ${r.partySize} · ${r.status.toLowerCase()}`,
    })),
    ...(d.loyaltyAccount?.transactions ?? []).map((t) => ({
      date: t.createdAt.slice(0, 10),
      label: `Loyalty ${t.points >= 0 ? "+" : ""}${formatNumber(t.points)} pts${t.reason ? ` — ${t.reason}` : ""}`,
    })),
  ];
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}
export async function fetchCustomerDetail(
  id: string, fallback: CustomerTimelineEntry[],
): Promise<ApiResult<CustomerTimelineEntry[]>> {
  const r = await backendRecord<BackendCustomerDetail>(
    "GET", `${V1}/admin/customers/${enc(id)}`);
  if (r.isSample) return { data: fallback, isSample: true };
  return { data: mapCustomerTimeline(r.data), isSample: false };
}

export interface CustomerPatch {
  firstName?: string; lastName?: string; phone?: string; tags?: string[];
  adminNotes?: string; allergenNotes?: string; seatingPreference?: string;
  consentSms?: boolean; consentEmail?: boolean;
}
export const patchCustomer = (
  id: string, patch: CustomerPatch, fallback: AdminCustomer,
): Promise<ApiResult<AdminCustomer>> =>
  backendRecord<BackendCustomer>("PATCH", `${V1}/admin/customers/${enc(id)}`, patch)
    .then((r): ApiResult<AdminCustomer> => r.isSample
      ? { data: { ...fallback, ...patch, name: [patch.firstName ?? fallback.name.split(" ")[0], patch.lastName].filter(Boolean).join(" ") }, isSample: true }
      : { data: { ...fallback, consentSms: patch.consentSms ?? fallback.consentSms, consentEmail: patch.consentEmail ?? fallback.consentEmail, tags: patch.tags ?? fallback.tags }, isSample: false });

export const anonymizeCustomer = (id: string, reason: string) =>
  apiRequest<{ id: string; anonymized: boolean }>("POST", `${V1}/admin/customers/${enc(id)}/anonymize`,
    { reason }, { id, anonymized: true }, { auth: true });
export const deleteCustomer = (id: string, reason: string) =>
  apiRequest<{ id: string; anonymized: boolean }>("POST", `${V1}/admin/customers/${enc(id)}/delete`,
    { reason }, { id, anonymized: true }, { auth: true });
export const exportCustomerData = (id: string) =>
  apiRequest<Record<string, unknown>>("GET", `${V1}/admin/customers/${enc(id)}/data-export`,
    undefined, {}, { auth: true });

/* =============================== STAFF =============================== */

/** Staff role labels shown in the UI. */
export type StaffRoleLabel = "Owner" | "Manager" | "Host" | "Kitchen";
export type BackendStaffRole = "OWNER" | "MANAGER" | "HOST" | "KITCHEN";
export const STAFF_ROLE_TO_BACKEND: Record<StaffRoleLabel, BackendStaffRole> = {
  Owner: "OWNER", Manager: "MANAGER", Host: "HOST", Kitchen: "KITCHEN",
};
/** Backend role names (incl. legacy ADMIN/STAFF) -> UI label. */
export const STAFF_ROLE_LABEL:
  Record<BackendStaffRole | "ADMIN" | "STAFF", StaffRoleLabel> = {
    OWNER: "Owner", ADMIN: "Manager", MANAGER: "Manager",
    HOST: "Host", KITCHEN: "Kitchen", STAFF: "Host",
  };
export interface AdminStaff {
  id: string; name: string; firstName: string; lastName: string;
  role: StaffRoleLabel; backendRoles: string[]; email: string; phone: string;
  status: "Active" | "Invited" | "Suspended"; rawStatus: string; lastActive: string;
}
interface BackendStaff {
  id: string; email: string; phone: string | null;
  firstName: string | null; lastName: string | null;
  roles: string[]; primaryRole: string; status: string;
  lastLoginAt: string | null; pendingInviteExpiresAt: string | null;
}
export function mapStaff(b: BackendStaff): AdminStaff {
  const firstName = b.firstName ?? "", lastName = b.lastName ?? "";
  return {
    id: b.id, firstName, lastName,
    name: [firstName, lastName].filter(Boolean).join(" ") || b.email,
    role: lookup(STAFF_ROLE_LABEL, b.primaryRole) ?? "Host",
    backendRoles: b.roles ?? [b.primaryRole],
    email: b.email, phone: b.phone ?? "—",
    status: b.status === "ACTIVE" ? "Active" : b.status === "INVITED" ? "Invited" : "Suspended",
    rawStatus: b.status,
    lastActive: b.status === "INVITED"
      ? "Invite pending"
      : b.lastLoginAt ? formatInstantDateTimeLabel(b.lastLoginAt) ?? "—" : "Never signed in",
  };
}
export async function fetchStaff(fallback: AdminStaff[], page = 1): Promise<PagedResult<AdminStaff>> {
  const r = await list<BackendStaff>(`/admin/staff?limit=100${pageQ(page)}`, []);
  if (r.isSample) return { data: fallback, isSample: true, total: fallback.length };
  const data = r.data.items.map(mapStaff);
  return { data, isSample: false, total: pageTotal(r, data.length) };
}
/** Invite DTO requires firstName; the UI collects email+role only, so the
 *  name is derived from the email local part until they accept and set it. */
export function inviteFirstName(email: string): string {
  const local = email.split("@")[0].split(/[._-]+/).filter(Boolean)[0] ?? "Staff";
  return local.charAt(0).toUpperCase() + local.slice(1);
}
export async function inviteStaff(
  email: string, roleLabel: StaffRoleLabel, fallback: AdminStaff,
): Promise<ApiResult<AdminStaff>> {
  const r = await backendRecord<BackendStaff>("POST", `${V1}/admin/staff/invite`,
    { email, firstName: inviteFirstName(email), roles: [STAFF_ROLE_TO_BACKEND[roleLabel]] });
  return r.isSample ? { data: fallback, isSample: true } : { data: mapStaff(r.data), isSample: false };
}
export async function updateStaff(
  member: AdminStaff, name: string, phone: string, roleLabel: StaffRoleLabel,
): Promise<ApiResult<AdminStaff>> {
  const [firstName, ...rest] = name.trim().split(/\s+/);
  const r = await backendRecord<BackendStaff>("PATCH", `${V1}/admin/staff/${enc(member.id)}`,
    { firstName, ...(rest.length ? { lastName: rest.join(" ") } : {}), phone });
  if (r.isSample) return { data: { ...member, name, phone, role: roleLabel }, isSample: true };
  let updated = mapStaff(r.data);
  const backendRole = STAFF_ROLE_TO_BACKEND[roleLabel];
  if (backendRole && !updated.backendRoles.includes(backendRole)) {
    const rr = await backendRecord<BackendStaff>("PATCH",
      `${V1}/admin/staff/${enc(member.id)}/roles`, { roles: [backendRole] });
    if (!rr.isSample) updated = mapStaff(rr.data);
  }
  return { data: updated, isSample: false };
}
const staffAction = (
  id: string, action: "deactivate" | "reactivate" | "resend-invite",
  fallback: AdminStaff,
): Promise<ApiResult<AdminStaff>> =>
  backendRecord<BackendStaff>("POST", `${V1}/admin/staff/${enc(id)}/${action}`)
    .then((r): ApiResult<AdminStaff> => r.isSample
      ? { data: fallback, isSample: true } : { data: mapStaff(r.data), isSample: false });
export const deactivateStaff = (m: AdminStaff) =>
  staffAction(m.id, "deactivate", { ...m, status: "Suspended", rawStatus: "DEACTIVATED" });
export const reactivateStaff = (m: AdminStaff) =>
  staffAction(m.id, "reactivate", { ...m, status: "Active", rawStatus: "ACTIVE" });
export const resendStaffInvite = (m: AdminStaff) => staffAction(m.id, "resend-invite", m);

export interface RoleCatalogueItem { name: string; displayName: string; description: string; assignableToStaff: boolean; permissions: string[]; activeUserCount: number }
export interface PermissionCatalogueItem { key: string; resource: string; action: string; roles: string[] }
export const fetchRoles = () =>
  apiRequest<{ items: RoleCatalogueItem[] }>("GET", `${V1}/admin/roles`, undefined, { items: [] }, { auth: true });
export const fetchPermissions = () =>
  apiRequest<{ items: PermissionCatalogueItem[] }>("GET", `${V1}/admin/permissions`, undefined, { items: [] }, { auth: true });

/** Dashboard modules in the staff access matrix. */
export type AdminModule =
  | "Dashboard" | "Reservations" | "Orders" | "Menu" | "Customers"
  | "Reports" | "Staff & access" | "Operations" | "Settings";
/** UI module -> backend permission resources. Edit = any non-read grant. */
export const MODULE_RESOURCES: Record<AdminModule, readonly string[]> = {
  Dashboard: ["dashboard"], Reservations: ["reservations", "waitlist"],
  Orders: ["orders"], Menu: ["menu"], Customers: ["customers"],
  Reports: ["reports"], "Staff & access": ["staff"],
  Operations: ["checklist", "notifications", "events"], Settings: ["settings", "content"],
};
export type AccessLevel = "Edit" | "View" | "No access";
export type AccessMatrix<
  M extends AdminModule = AdminModule,
  L extends StaffRoleLabel = StaffRoleLabel,
> = Record<L, Record<M, AccessLevel>>;
export function accessMatrix<
  M extends AdminModule, L extends StaffRoleLabel,
>(
  roles: readonly RoleCatalogueItem[],
  modules: readonly M[],
  roleLabels: readonly L[],
): AccessMatrix<M, L> {
  // Assertions justified: both records are filled for every label/module
  // in the loops below before the matrix is returned.
  const out = {} as AccessMatrix<M, L>;
  for (const label of roleLabels) {
    const backend = STAFF_ROLE_TO_BACKEND[label];
    const perms = roles.find((r) => r.name === backend)?.permissions ?? [];
    out[label] = {} as Record<M, AccessLevel>;
    for (const mod of modules) {
      const resources = MODULE_RESOURCES[mod];
      const mine = perms.filter((p) => resources.includes(p.split(".")[0]));
      out[label][mod] = mine.some((p) => !p.endsWith(".read")) ? "Edit"
        : mine.length ? "View" : "No access";
    }
  }
  return out;
}

/* ============================== CONTENT ============================== */

export interface ContentBlock {
  id: string; pageKey: string; blockKey: string; title: string | null;
  body: string | null; data: unknown; imageUrl: string | null;
  isPlaceholder: boolean; isPublished: boolean; sortOrder: number;
}
export const fetchContentBlocks = (fallback: ContentBlock[] = [], page = 1) =>
  list<ContentBlock>(`/admin/content/content-blocks?limit=100${pageQ(page)}`, fallback);
export interface ContentBlockInput {
  pageKey: string; blockKey: string; title?: string | null; body?: string | null;
  data?: unknown; isPlaceholder?: boolean; isPublished?: boolean; sortOrder?: number;
}
export const createContentBlock = (input: ContentBlockInput, fallback: ContentBlock) =>
  apiRequest<ContentBlock>("POST", `${V1}/admin/content/content-blocks`, input, fallback, { auth: true });
export const updateContentBlock = (id: string, input: Partial<ContentBlockInput>, fallback: ContentBlock) =>
  apiRequest<ContentBlock>("PATCH", `${V1}/admin/content/content-blocks/${enc(id)}`, input, fallback, { auth: true });
export const deleteContentBlock = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/content-blocks/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

/** Upsert by (pageKey, blockKey) against the loaded block list. */
export async function upsertContentBlock(
  existing: ContentBlock | undefined, input: ContentBlockInput, fallback: ContentBlock,
): Promise<ApiResult<ContentBlock>> {
  return existing
    ? updateContentBlock(existing.id, input, fallback)
    : createContentBlock(input, fallback);
}
export const findBlock = (
  blocks: readonly ContentBlock[], pageKey: string, blockKey: string,
): ContentBlock | undefined =>
  blocks.find((b) => b.pageKey === pageKey && b.blockKey === blockKey);

export interface FaqRow { id: string; category: string; q: string; a: string; isPublished: boolean }
interface BackendFaq { id: string; category: string; question: string; answer: string; isPublished: boolean }
export const mapFaq = (b: BackendFaq): FaqRow =>
  ({ id: b.id, category: b.category, q: b.question, a: b.answer, isPublished: b.isPublished });
export async function fetchFaqs(fallback: FaqRow[], page = 1): Promise<PagedResult<FaqRow>> {
  const r = await list<BackendFaq>(`/admin/content/faq?limit=100&sort=sortOrder:asc${pageQ(page)}`, []);
  if (r.isSample) return { data: fallback, isSample: true, total: fallback.length };
  const data = r.data.items.map(mapFaq);
  return { data, isSample: false, total: pageTotal(r, data.length) };
}
export async function createFaq(
  q: string, a: string, fallback: FaqRow,
): Promise<ApiResult<FaqRow>> {
  const r = await backendRecord<BackendFaq>("POST", `${V1}/admin/content/faq`,
    { category: "General", question: q, answer: a, isPublished: true });
  return r.isSample ? { data: fallback, isSample: true } : { data: mapFaq(r.data), isSample: false };
}
export const updateFaq = (
  id: string,
  patch: { category?: string; question?: string; answer?: string; isPublished?: boolean },
  fallback: FaqRow,
): Promise<ApiResult<FaqRow>> =>
  backendRecord<BackendFaq>("PATCH", `${V1}/admin/content/faq/${enc(id)}`, patch)
    .then((r): ApiResult<FaqRow> => r.isSample ? { data: fallback, isSample: true } : { data: mapFaq(r.data), isSample: false });
export const deleteFaq = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/faq/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

export interface GalleryRow { id: string; src: string; alt: string; category: string; caption: string }
interface BackendGallery { id: string; category: string; imageUrl: string; imageAlt: string; caption: string | null; isPublished: boolean }
/** Backend gallery enum is FOOD|ROOM|BAR|EVENTS; UI also has Kitchen/Private
 *  (mapped to FOOD/EVENTS on save — the distinction is not storable). */
export type GalleryCategoryLabel = "Room" | "Bar" | "Food" | "Kitchen" | "Private";
export type BackendGalleryCategory = "FOOD" | "ROOM" | "BAR" | "EVENTS";
export const GALLERY_TO_BACKEND:
  Record<GalleryCategoryLabel, BackendGalleryCategory> = {
    Room: "ROOM", Bar: "BAR", Food: "FOOD", Kitchen: "FOOD", Private: "EVENTS",
  };
export const GALLERY_FROM_BACKEND:
  Record<BackendGalleryCategory, GalleryCategoryLabel> = {
    ROOM: "Room", BAR: "Bar", FOOD: "Food", EVENTS: "Private",
  };
export const mapGallery = (b: BackendGallery): GalleryRow => ({
  id: b.id, src: b.imageUrl, alt: b.imageAlt,
  category: lookup(GALLERY_FROM_BACKEND, b.category) ?? "Room",
  caption: b.caption ?? "",
});
export async function fetchGallery(fallback: GalleryRow[], page = 1): Promise<PagedResult<GalleryRow>> {
  const r = await list<BackendGallery>(`/admin/content/gallery?limit=100&sort=sortOrder:asc${pageQ(page)}`, []);
  if (r.isSample) return { data: fallback, isSample: true, total: fallback.length };
  const data = r.data.items.map(mapGallery);
  return { data, isSample: false, total: pageTotal(r, data.length) };
}
export async function createGalleryItem(
  input: { category: string; imageUrl: string; imageAlt: string; caption?: string },
  fallback: GalleryRow,
): Promise<ApiResult<GalleryRow>> {
  const r = await backendRecord<BackendGallery>("POST", `${V1}/admin/content/gallery`,
    { category: lookup(GALLERY_TO_BACKEND, input.category) ?? "ROOM", imageUrl: input.imageUrl, imageAlt: input.imageAlt, ...(input.caption ? { caption: input.caption } : {}) });
  return r.isSample ? { data: fallback, isSample: true } : { data: mapGallery(r.data), isSample: false };
}
export async function updateGalleryItem(
  row: GalleryRow,
): Promise<ApiResult<GalleryRow>> {
  const r = await backendRecord<BackendGallery>("PATCH", `${V1}/admin/content/gallery/${enc(row.id)}`,
    { category: lookup(GALLERY_TO_BACKEND, row.category) ?? "ROOM", caption: row.caption || null });
  return r.isSample ? { data: row, isSample: true } : { data: mapGallery(r.data), isSample: false };
}
export const deleteGalleryItem = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/gallery/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

export interface PressRow { id: string; outletName: string | null; quote: string | null; awardLabel: string | null; url: string | null; isPlaceholder: boolean; isPublished: boolean }
export const fetchPressItems = (fallback: PressRow[] = [], page = 1) => list<PressRow>(`/admin/content/press?limit=100${pageQ(page)}`, fallback);
export const createPressItem = (input: Partial<Omit<PressRow, "id">>, fallback: PressRow) =>
  apiRequest<PressRow>("POST", `${V1}/admin/content/press`, input, fallback, { auth: true });
export const updatePressItem = (id: string, input: Partial<Omit<PressRow, "id">>, fallback: PressRow) =>
  apiRequest<PressRow>("PATCH", `${V1}/admin/content/press/${enc(id)}`, input, fallback, { auth: true });
export const deletePressItem = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/press/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

export interface TeamRow { id: string; name: string; roleTitle: string; bio: string | null; photoUrl: string | null; isPublished: boolean }
export const fetchTeam = (fallback: TeamRow[] = [], page = 1) => list<TeamRow>(`/admin/content/team?limit=100&sort=sortOrder:asc${pageQ(page)}`, fallback);
export const createTeamMember = (input: { name: string; roleTitle: string; bio?: string; photoUrl?: string; isPublished?: boolean }, fallback: TeamRow) =>
  apiRequest<TeamRow>("POST", `${V1}/admin/content/team`, input, fallback, { auth: true });
export const updateTeamMember = (id: string, input: Partial<Omit<TeamRow, "id">>, fallback: TeamRow) =>
  apiRequest<TeamRow>("PATCH", `${V1}/admin/content/team/${enc(id)}`, input, fallback, { auth: true });
export const deleteTeamMember = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/team/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

export interface TimelineRow { id: string; year: string; title: string; note: string }
interface BackendTimeline { id: string; yearLabel: string; title: string; body: string | null; isPublished: boolean }
export const mapTimeline = (b: BackendTimeline): TimelineRow =>
  ({ id: b.id, year: b.yearLabel, title: b.title, note: b.body ?? "" });
export async function fetchTimeline(fallback: TimelineRow[], page = 1): Promise<PagedResult<TimelineRow>> {
  const r = await list<BackendTimeline>(`/admin/content/timeline?limit=100&sort=sortOrder:asc${pageQ(page)}`, []);
  if (r.isSample) return { data: fallback, isSample: true, total: fallback.length };
  const data = r.data.items.map(mapTimeline);
  return { data, isSample: false, total: pageTotal(r, data.length) };
}
export async function createTimelineItem(
  row: Omit<TimelineRow, "id">, fallback: TimelineRow,
): Promise<ApiResult<TimelineRow>> {
  const r = await backendRecord<BackendTimeline>("POST", `${V1}/admin/content/timeline`,
    { yearLabel: row.year, title: row.title, body: row.note, isPublished: true });
  return r.isSample ? { data: fallback, isSample: true } : { data: mapTimeline(r.data), isSample: false };
}
export const updateTimelineItem = (
  id: string,
  patch: { yearLabel?: string; title?: string; body?: string; isPublished?: boolean },
  fallback: TimelineRow,
): Promise<ApiResult<TimelineRow>> =>
  backendRecord<BackendTimeline>("PATCH", `${V1}/admin/content/timeline/${enc(id)}`, patch)
    .then((r): ApiResult<TimelineRow> => r.isSample ? { data: fallback, isSample: true } : { data: mapTimeline(r.data), isSample: false });
export const deleteTimelineItem = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/timeline/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

export interface SupplierRow { id: string; name: string; kind: string | null; distanceLabel: string | null; isPublished: boolean }
export const fetchSuppliers = (fallback: SupplierRow[] = [], page = 1) => list<SupplierRow>(`/admin/content/suppliers?limit=100&sort=sortOrder:asc${pageQ(page)}`, fallback);
export const createSupplier = (input: { name: string; kind?: string; distanceLabel?: string; isPublished?: boolean }, fallback: SupplierRow) =>
  apiRequest<SupplierRow>("POST", `${V1}/admin/content/suppliers`, input, fallback, { auth: true });
export const updateSupplier = (id: string, input: Partial<Omit<SupplierRow, "id">>, fallback: SupplierRow) =>
  apiRequest<SupplierRow>("PATCH", `${V1}/admin/content/suppliers/${enc(id)}`, input, fallback, { auth: true });
export const deleteSupplier = (id: string) =>
  apiRequest<{ deleted: boolean; id: string }>("DELETE", `${V1}/admin/content/suppliers/${enc(id)}`,
    undefined, { deleted: true, id }, { auth: true });

export interface ContactMessageRow {
  id: string; code: string; name: string; email: string; phone: string | null;
  topic: string | null; subject: string | null; message: string;
  status: "NEW" | "READ" | "REPLIED" | "ARCHIVED" | "SPAM"; createdAt: string;
}
export const fetchContactMessages = (fallback: ContactMessageRow[] = [], status?: string, page = 1) =>
  list<ContactMessageRow>(`/admin/content/contact-messages?limit=100${status ? `&status=${enc(status)}` : ""}${pageQ(page)}`, fallback);
export const fetchContactMessage = (id: string, fallback: ContactMessageRow) =>
  apiRequest<ContactMessageRow>("GET", `${V1}/admin/content/contact-messages/${enc(id)}`, undefined, fallback, { auth: true });
export const updateContactMessageStatus = (id: string, status: ContactMessageRow["status"], fallback: ContactMessageRow) =>
  apiRequest<ContactMessageRow>("PATCH", `${V1}/admin/content/contact-messages/${enc(id)}`, { status }, fallback, { auth: true });

export interface NewsletterRow { id: string; email: string; source: string | null; status: "pending" | "confirmed" | "unsubscribed"; createdAt: string }
export interface NewsletterList {
  items: NewsletterRow[];
  counts: { confirmed: number; pending: number; unsubscribed: number };
  /** Backend list total (meta.total); = items.length in demo. */
  total: number;
}
export async function fetchNewsletter(fallback: NewsletterList, page = 1): Promise<ApiResult<NewsletterList>> {
  const r = await apiRequest<NewsletterList & { meta?: { total?: number } }>(
    "GET", `${V1}/admin/content/newsletter?limit=100${pageQ(page)}`, undefined,
    { ...fallback }, { auth: true });
  const items = r.data.items ?? [];
  return {
    data: { items, counts: r.data.counts, total: r.data.meta?.total ?? items.length },
    isSample: r.isSample,
  };
}
/* NOTE: GET /admin/content/newsletter/export returns a CSV file
 * (StreamableFile), not the JSON envelope apiRequest unwraps, so the UI
 * exports client-side from the real list above until the shared client
 * grows a file-download path. */
