/**
 * Backend payload -> frontend view-model mappers.
 *
 * Backend truth (apps/api, docs/api/openapi.json): success envelope
 * { success, data, requestId }, money in integer cents, enums in
 * SCREAMING_SNAKE, list payloads { items, meta }, menu as a
 * menus/sections/categories/items tree. The UI view models in
 * src/lib/types.ts (dollars, display labels) stay unchanged — all
 * translation happens here so no page redesigns.
 */
import type { z } from "zod";
import { isRecord } from "@/lib/guards";
import { formatInstantTimeLabel, instantDateISO } from "@/lib/format";
import type {
  Allergen, Category, Cents, DietaryTag, Dish, DishBadge, EventCategory,
  GalleryCategory, GalleryImage, OrderType, RestaurantEvent, Review,
  ReviewSource, Suite,
} from "@/lib/types";

type Obj = Record<string, unknown>;

function obj(value: unknown): Obj {
  return isRecord(value) ? value : {};
}
function arr(value: unknown): Obj[] {
  return Array.isArray(value) ? value.map(obj) : [];
}
function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Integer cents (backend) -> dollars (frontend view models). */
export function centsToDollars(cents: unknown): number {
  return num(cents) / 100;
}
/** Dollars (frontend forms) -> integer cents (backend DTOs). */
export function dollarsToCents(dollars: number): Cents {
  // Justified assertion: Math.round guarantees an integer; the brand
  // only records the unit so cents/dollars cannot be swapped silently.
  return Math.round(dollars * 100) as Cents;
}

/**
 * Unwrap { success, data, requestId }; pass bare bodies through.
 *
 * Pass a Zod schema to validate the payload (preferred for auth and
 * any shape the caller then trusts); the schema's output type is
 * returned and a mismatch throws ZodError for the caller to map.
 * Without a schema the generic is caller-asserted — the one justified
 * assertion in this module, kept for the many list/detail mappers
 * that already narrow field by field from `unknown`.
 */
export function unwrapEnvelope<T>(
  body: unknown,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): T;
export function unwrapEnvelope<T>(body: unknown): T;
export function unwrapEnvelope<T>(
  body: unknown,
  schema?: z.ZodType<T, z.ZodTypeDef, unknown>,
): T {
  const data =
    isRecord(body) && "success" in body && "data" in body ? body.data : body;
  if (schema) return schema.parse(data);
  // Justified: see docblock — caller asserts T, or passes a schema.
  return data as T;
}

/* ------------------------------- menu ------------------------------- */

const DIETARY_LABELS = {
  VEGETARIAN: "vegetarian", VEGAN: "vegan",
  GLUTEN_FREE: "gluten-free", SPICY: "spicy",
} satisfies Record<DietaryTag, string>;
const ALLERGEN_LABELS = {
  NUTS: "nuts", DAIRY: "dairy", GLUTEN: "gluten",
  SHELLFISH: "shellfish", EGG: "egg", SOY: "soy",
} satisfies Record<Allergen, string>;
const BADGE_LABELS = {
  NEW: "New", POPULAR: "Popular",
  CHEFS_PICK: "Chef's pick", SIGNATURE: "Signature",
} satisfies Record<DishBadge, string>;

const ORDERABLE_LABELS = {
  PICKUP: "pickup", DELIVERY: "delivery",
} satisfies Record<OrderType, string>;

/**
 * Backend enum values -> display labels. Unknown values (a backend
 * enum addition) degrade to a readable label instead of crashing;
 * the `satisfies` maps above keep known keys exact at compile time.
 */
function labelList(
  value: unknown,
  labels: Readonly<Record<string, string>>,
): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string")
    .map((v) => labels[v] ?? v.toLowerCase().replace(/_/g, "-"));
}

function labelFor(
  labels: Readonly<Record<string, string>>,
  value: unknown,
  fallback: string,
): string {
  const key = str(value);
  return labels[key] ?? (key || fallback);
}

export function mapMenuItem(item: unknown, categoryId?: string): Dish {
  const i = obj(item);
  return {
    id: str(i.id),
    slug: str(i.slug),
    name: str(i.name),
    description: str(i.description),
    price: centsToDollars(i.priceCents),
    imageUrl: typeof i.imageUrl === "string" ? i.imageUrl : null,
    imageAlt: str(i.imageAlt, str(i.name)),
    category: categoryId ?? str(i.categoryId),
    dietary: labelList(i.dietaryTags, DIETARY_LABELS),
    allergens: labelList(i.allergens, ALLERGEN_LABELS),
    badges: labelList(i.badges, BADGE_LABELS),
    isSoldOut: i.soldOut === true || i.status === "SOLD_OUT",
    orderableFor: labelList(i.orderableFor, ORDERABLE_LABELS),
    prepMinutes: typeof i.prepMinutes === "number" ? i.prepMinutes : undefined,
    // costPrice is intentionally NOT mapped: the public menu payload
    // has no cost field and must never expose one.
  };
}

interface MenuTree { dishes: Dish[]; categories: Category[] }

/** GET /public/menu tree -> flat dishes + categories for the UI. */
export function mapMenuTree(data: unknown): MenuTree {
  const root = obj(data);
  const dishes: Dish[] = [];
  const categories: Category[] = [];
  const seenCategory = new Set<string>();

  const visitCategory = (category: Obj) => {
    const id = str(category.id) || str(category.slug);
    const items = arr(category.items);
    if (id && !seenCategory.has(id)) {
      seenCategory.add(id);
      categories.push({
        id,
        label: str(category.name, id),
        dishCount: items.length,
      });
    }
    for (const item of items) dishes.push(mapMenuItem(item, id));
  };

  for (const menu of arr(root.menus)) {
    for (const section of arr(menu.sections)) {
      for (const category of arr(section.categories)) visitCategory(category);
    }
    for (const category of arr(menu.categories)) visitCategory(category);
  }
  for (const category of arr(root.standaloneCategories)) visitCategory(category);
  return { dishes, categories };
}

/** GET /public/menu/items/:slug -> Dish (category id from detail). */
export function mapDishDetail(data: unknown): Dish | null {
  const root = obj(data);
  const item = obj(root.item ?? data);
  if (!item.id && !item.slug) return null;
  const category = obj(item.category);
  return mapMenuItem(item, str(category.id) || str(item.categoryId) || undefined);
}

/* ------------------------------ reviews ----------------------------- */

const REVIEW_SOURCE_LABELS = {
  DIRECT_BOOKING: "Direct booking", GOOGLE: "Google",
  TRIPADVISOR: "Tripadvisor", OTHER: "Guest review",
} satisfies Record<ReviewSource, string>;

export function mapReviews(data: unknown): Review[] {
  // Public list is published-only server-side; status is therefore
  // always "published" here (sample data keeps its mixed statuses).
  return arr(obj(data).items).map((r) => ({
    id: str(r.id),
    author: str(r.authorName, "Guest"),
    rating: num(r.rating),
    text: str(r.body),
    source: labelFor(REVIEW_SOURCE_LABELS, r.source, "Guest review"),
    verifiedBooking: r.isVerified === true,
    status: "published" as const,
    date: str(r.visitedAt) || str(r.createdAt).slice(0, 10),
    reply: typeof r.ownerReply === "string" ? r.ownerReply : undefined,
    pinned: r.isPinned === true,
    dishTag: Array.isArray(r.dishTags) && typeof r.dishTags[0] === "string"
      ? r.dishTags[0]
      : undefined,
  }));
}

/* ------------------------------- suites ------------------------------ */

export function mapSuites(data: unknown): Suite[] {
  return arr(obj(data).suites).map((s) => ({
    id: str(s.id),
    name: str(s.name),
    imageUrl: str(s.imageUrl),
    imageAlt: str(s.imageAlt, str(s.name)),
    seated: num(s.seatedCapacity),
    standing: num(s.standingCapacity),
    hours: str(s.hoursLabel, "By arrangement"),
    minimumSpend: centsToDollars(s.minimumSpendCents),
    roomFee: centsToDollars(s.roomFeeCents),
    features: Array.isArray(s.features)
      ? s.features.filter((f): f is string => typeof f === "string")
      : [],
  }));
}

/* ------------------------------ gallery ------------------------------ */

const GALLERY_CATEGORY_LABELS = {
  FOOD: "Food", ROOM: "Room", BAR: "Bar", EVENTS: "Events",
} satisfies Record<GalleryCategory, string>;

export function mapGallery(data: unknown): GalleryImage[] {
  return arr(obj(data).items).map((g) => ({
    id: str(g.id),
    src: str(g.imageUrl),
    alt: str(g.imageAlt),
    category: labelFor(GALLERY_CATEGORY_LABELS, g.category, ""),
    caption: str(g.caption),
  }));
}

/* ------------------------------- events ------------------------------ */

const EVENT_CATEGORY_LABELS = {
  TASTING: "Tasting", CHEFS_TABLE: "Chef's Table", CLASS: "Classes",
  FREE: "Free", SPECIAL: "Special",
} satisfies Record<EventCategory, string>;

function displayTime(iso: string): string {
  return formatInstantTimeLabel(iso) ?? "";
}

export function mapEvents(data: unknown): RestaurantEvent[] {
  return arr(obj(data).items).map((e) => {
    const tiers = arr(e.tiers).map((t) => ({
      id: str(t.id),
      name: str(t.name),
      price: centsToDollars(t.priceCents),
      seatsLeft: typeof t.seatsLeft === "number" ? t.seatsLeft : undefined,
    }));
    const startsAt = str(e.startsAt);
    return {
      id: str(e.id),
      title: str(e.title),
      // Restaurant calendar day, matching displayTime (batch 59):
      // a UTC slice put late-evening events on the next day.
      date: instantDateISO(startsAt) ?? startsAt.slice(0, 10),
      time: displayTime(startsAt),
      room: str(e.roomLabel),
      pricePerPerson: e.isFree === true || tiers.length === 0
        ? 0
        : Math.min(...tiers.map((t) => t.price)),
      capacity: num(e.capacity),
      seatsLeft: num(e.seatsLeft),
      category: labelFor(EVENT_CATEGORY_LABELS, e.category, ""),
      imageUrl: str(e.imageUrl),
      imageAlt: str(e.imageAlt, str(e.title)),
      includes: Array.isArray(e.includes)
        ? e.includes.filter((x): x is string => typeof x === "string").join(" ")
        : str(e.description),
      soldOut: e.isSoldOut === true || e.displayStatus === "SOLD_OUT",
      tiers: tiers.length ? tiers : undefined,
    };
  });
}

/* ---------------------------- form helpers --------------------------- */

/** "Dining Room" -> "dining-room", "Chef's Counter" -> "chefs-counter". */
export function areaSlug(area: string): string {
  return area
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Split a full-name form field into backend firstName/lastName. */
export function splitName(fullName: string): { firstName: string; lastName?: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] ?? "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

/** Reference code from enquiry-style responses ({ reference } / { code }). */
export function referenceCode(data: unknown): string | undefined {
  const d = obj(data);
  if (typeof d.reference === "string" && d.reference) return d.reference;
  if (typeof d.code === "string" && d.code) return d.code;
  return undefined;
}

/**
 * Backend pagination meta ({ page, limit, total }) narrowed from an
 * untrusted list payload; null when absent/mistyped so callers fall
 * back to the shown count instead of trusting a cast.
 */
export function paginationMeta(
  data: unknown,
): { page: number; limit: number; total: number } | null {
  if (!isRecord(data) || !isRecord(data.meta)) return null;
  const { page, limit, total } = data.meta;
  return typeof page === "number" && typeof limit === "number" &&
    typeof total === "number"
    ? { page, limit, total }
    : null;
}
