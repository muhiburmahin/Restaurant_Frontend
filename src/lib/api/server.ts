import "server-only";
import { resolveApiBaseUrl } from "./config";
import { ENDPOINTS } from "./endpoints";
import { ApiError, networkError, normalizeError } from "./errors";
import {
  centsToDollars, mapDishDetail, mapEvents, mapGallery, mapMenuTree,
  mapReviews, mapSuites, paginationMeta, unwrapEnvelope,
} from "./mappers";
import { isRecord, numberField, stringField } from "@/lib/guards";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { formatAddress } from "@/lib/format";
import { CATEGORIES, DISHES } from "@/lib/sample/menu";
import { EVENTS } from "@/lib/sample/events";
import { GALLERY } from "@/lib/sample/gallery";
import { REVIEWS } from "@/lib/sample/reviews";
import { SUITES } from "@/lib/sample/suites";
import type { Category, Dish, GalleryImage, RestaurantEvent, Review, Suite } from "@/lib/types";

/**
 * Server-only API client (never in the browser bundle).
 *
 * Reconciled with the backend: /api/v1 prefix, { success, data }
 * envelope, integer cents, Bearer auth (no session cookie exists,
 * so nothing is forwarded — public reads are anonymous and cached
 * by the backend; attaching credentials would bypass that cache).
 *
 * Demo mode (neither API_BASE_URL nor NEXT_PUBLIC_API_BASE_URL set):
 * labelled sample fallback. Backend configured: failures THROW so
 * the route error boundary surfaces them — sample data is never
 * silently substituted for a real error. The one exception is a
 * dish 404, which maps to data:null so the page can notFound().
 */
const API_BASE_URL = resolveApiBaseUrl(
  process.env.API_BASE_URL,
  process.env.NEXT_PUBLIC_API_BASE_URL,
);

export interface ApiResult<T> {
  data: T; isSample: boolean;
  /** Backend meta.total for paginated lists; sample length in demo. */
  total?: number;
}

async function serverGetRaw(
  path: string,
  opts: { revalidate?: number } = {},
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(2500),
      next: { revalidate: opts.revalidate ?? 300 },
    });
  } catch (cause) {
    throw networkError(cause);
  }
  if (!res.ok) throw await normalizeError(res);
  try {
    const body: unknown = await res.json();
    return unwrapEnvelope(body);
  } catch {
    throw new ApiError(res.status, "The server returned an unreadable response.", "BAD_RESPONSE");
  }
}

async function serverGet<T>(
  path: string,
  fallback: T,
  map: (data: unknown) => T,
  opts: { revalidate?: number } = {},
): Promise<ApiResult<T>> {
  if (!API_BASE_URL) return { data: fallback, isSample: true };
  const data = await serverGetRaw(path, opts);
  return { data: map(data), isSample: false };
}

export const getCategories = (): Promise<ApiResult<Category[]>> =>
  serverGet(ENDPOINTS.menu, CATEGORIES, (d) => mapMenuTree(d).categories, { revalidate: 300 });

export const getDishes = (): Promise<ApiResult<Dish[]>> =>
  serverGet(ENDPOINTS.menu, DISHES, (d) => mapMenuTree(d).dishes, { revalidate: 300 });

export async function getDish(slug: string): Promise<ApiResult<Dish | null>> {
  const fallback = DISHES.find((d) => d.slug === slug) ?? null;
  if (!API_BASE_URL) return { data: fallback, isSample: true };
  try {
    const data = await serverGetRaw(ENDPOINTS.dish(slug), { revalidate: 300 });
    return { data: mapDishDetail(data), isSample: false };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { data: null, isSample: false };
    }
    throw error;
  }
}

export const getReviews = (): Promise<ApiResult<Review[]>> =>
  serverGet(`${ENDPOINTS.reviews}?limit=100`, REVIEWS, mapReviews, { revalidate: 600 });

export const getSuites = (): Promise<ApiResult<Suite[]>> =>
  serverGet(ENDPOINTS.privateDining, SUITES, mapSuites, { revalidate: 3600 });

const listTotal = (data: unknown, shown: number): number =>
  paginationMeta(data)?.total ?? shown;

/**
 * Load-more for public lists: fetch pages 1..`pages` (limit=100,
 * backend ?page&limit) and append deduped by id. Demo mode returns
 * the labelled sample with total = sample length, so no pager ever
 * renders over sample data. Configured failures throw as before.
 */
async function serverGetPages<T extends { id: string }>(
  endpoint: string, fallback: T[], map: (data: unknown) => T[],
  pages: number, revalidate: number,
): Promise<ApiResult<T[]>> {
  if (!API_BASE_URL) return { data: fallback, isSample: true, total: fallback.length };
  const count = Math.min(20, Math.max(1, Math.floor(pages) || 1));
  const slices = await Promise.all(
    Array.from({ length: count }, (_, i) =>
      serverGetRaw(`${endpoint}?limit=100&page=${i + 1}`, { revalidate })),
  );
  const seen = new Set<string>();
  const data: T[] = [];
  for (const slice of slices) {
    for (const item of map(slice)) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      data.push(item);
    }
  }
  return { data, isSample: false, total: listTotal(slices[0], data.length) };
}

export const getGallery = (pages = 1): Promise<ApiResult<GalleryImage[]>> =>
  serverGetPages(ENDPOINTS.gallery, GALLERY, mapGallery, pages, 3600);

export const getEvents = (pages = 1): Promise<ApiResult<RestaurantEvent[]>> =>
  serverGetPages(ENDPOINTS.events, EVENTS, mapEvents, pages, 600);

/**
 * Restaurant profile merged over the design constants. No page
 * consumes this yet (constants are read directly site-wide); the
 * merge keeps the helper honest for when pages are rewired.
 */
export async function getRestaurant(): Promise<ApiResult<typeof RESTAURANT>> {
  if (!API_BASE_URL) return { data: RESTAURANT, isSample: true };
  const raw: unknown = await serverGetRaw(ENDPOINTS.restaurant, { revalidate: 3600 });
  const data = isRecord(raw) ? raw : {};
  const profile = isRecord(data.profile) ? data.profile : {};
  const location = isRecord(data.location) ? data.location : {};
  const walkInWait = isRecord(data.walkInWait) ? data.walkInWait : {};
  const taxes = Array.isArray(data.taxes) ? data.taxes.filter(isRecord) : [];
  const tax = taxes.find((t) => t.isActive !== false);
  const rateMilliPercent = tax ? numberField(tax, "rateMilliPercent") : undefined;
  return {
    isSample: false,
    data: {
      ...RESTAURANT,
      name: stringField(profile, "name") || RESTAURANT.name,
      tagline: stringField(profile, "tagline") || RESTAURANT.tagline,
      phone:
        stringField(profile, "phone") || stringField(location, "phone") ||
        RESTAURANT.phone,
      email:
        stringField(profile, "email") || stringField(location, "email") ||
        RESTAURANT.email,
      address:
        formatAddress([
          stringField(location, "addressLine1"),
          stringField(location, "addressLine2"),
          stringField(location, "city"),
          [stringField(location, "state"), stringField(location, "postalCode")]
            .filter(Boolean).join(" "),
        ]) || RESTAURANT.address,
      walkInWaitMinutes:
        numberField(walkInWait, "minutes") ??
        numberField(location, "walkInWaitMinutes") ??
        RESTAURANT.walkInWaitMinutes,
      taxRate: rateMilliPercent ? rateMilliPercent / 100000 : RESTAURANT.taxRate,
    },
  };
}

export { centsToDollars };
