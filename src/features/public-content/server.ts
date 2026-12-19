import "server-only";
import { resolveApiBaseUrl } from "@/lib/api/config";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { ApiError, networkError, normalizeError } from "@/lib/api/errors";
import { unwrapEnvelope } from "@/lib/api/mappers";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { CAREERS } from "@/lib/sample/careers";
import { FAQS } from "@/lib/sample/faqs";
import {
  mapCareerRole, mapCareerRoles, mapContentBlocks, mapFaqs, mapLegalContent,
  mapPress, mapRestaurantProfile, mapStory,
  type BackendLegal, type BackendPress, type CareerRole, type ContentBlock,
  type FaqItem, type RestaurantProfile, type StoryData,
} from "./mappers";

/**
 * Server reads for the public-content pages (careers, press, legal,
 * FAQ, about). Same contract as src/lib/api/server.ts, which has no
 * helpers for these endpoints and is outside this worker's scope:
 *
 * - Demo mode (no API base URL): labelled sample fallback, no fetch.
 * - Backend configured: real data; failures THROW to the route error
 *   boundary — sample data is never silently substituted.
 *
 * Paths not yet in ENDPOINTS (press/faq/story/career detail) are kept
 * here until the lib/api owner adds them.
 */
const API_BASE_URL = resolveApiBaseUrl(
  process.env.API_BASE_URL,
  process.env.NEXT_PUBLIC_API_BASE_URL,
);

export interface PublicResult<T> { data: T; isSample: boolean }

const PATHS = {
  press: "/api/v1/public/press",
  faq: "/api/v1/public/faq?limit=100",
  story: "/api/v1/public/story",
  careers: `${ENDPOINTS.careers}?limit=100`,
  career: (id: string) => `${ENDPOINTS.careers}/${encodeURIComponent(id)}`,
} as const;

async function serverGetRaw(path: string, revalidate = 300): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(2500),
      next: { revalidate },
    });
  } catch (cause) {
    throw networkError(cause);
  }
  if (!res.ok) throw await normalizeError(res);
  try {
    return unwrapEnvelope(await res.json());
  } catch {
    throw new ApiError(res.status, "The server returned an unreadable response.", "BAD_RESPONSE");
  }
}

async function serverGet<T>(
  path: string,
  fallback: T,
  map: (data: unknown) => T,
  revalidate = 300,
): Promise<PublicResult<T>> {
  if (!API_BASE_URL) return { data: fallback, isSample: true };
  return { data: map(await serverGetRaw(path, revalidate)), isSample: false };
}

/** Open roles for /careers. Demo: the labelled sample roles. */
export const getCareerRoles = (): Promise<PublicResult<CareerRole[]>> =>
  serverGet(PATHS.careers, CAREERS, mapCareerRoles);

/** One open role by id or slug; null in demo mode or when closed/gone. */
export async function getCareerRole(id: string): Promise<PublicResult<CareerRole | null>> {
  if (!API_BASE_URL) {
    return { data: CAREERS.find((c) => c.id === id) ?? null, isSample: true };
  }
  try {
    return { data: mapCareerRole(await serverGetRaw(PATHS.career(id))), isSample: false };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { data: null, isSample: false };
    }
    throw error;
  }
}

/**
 * Published CMS blocks for a page key (HOME, STORY, VISIT, LOYALTY,
 * PRESS, PRIVACY, TERMS, FOOTER, ANNOUNCEMENT). There is no FAQ key —
 * the backend rejects unknown keys, and /public/faq covers FAQs.
 * Demo: no blocks, so pages keep their labelled placeholders/sample.
 */
export type ContentPageKey =
  | "HOME" | "STORY" | "VISIT" | "LOYALTY" | "PRESS"
  | "PRIVACY" | "TERMS" | "FOOTER" | "ANNOUNCEMENT";

export const getContentBlocks = (
  key: ContentPageKey,
): Promise<PublicResult<ContentBlock[]>> =>
  serverGet(ENDPOINTS.content(key), [], mapContentBlocks, 60);

/**
 * Press page data. Demo returns null so the page falls back to the
 * admin content-slots (localStorage) + honest placeholders; when a
 * backend is configured its data wins over local slots entirely.
 */
export const getPressContent = (): Promise<PublicResult<BackendPress | null>> =>
  serverGet<BackendPress | null>(PATHS.press, null, mapPress, 60);

/**
 * Privacy/Terms body from the PRIVACY / TERMS content blocks.
 * Demo returns null (local content-slots / placeholder skeleton);
 * configured returns the backend body, empty when still placeholder.
 */
export const getLegalContent = (
  slotKey: "privacy" | "terms",
): Promise<PublicResult<BackendLegal | null>> =>
  serverGet<BackendLegal | null>(
    ENDPOINTS.content(slotKey.toUpperCase()),
    null,
    mapLegalContent,
    60,
  );

/** Published FAQs. Demo: the labelled sample questions. */
export const getFaqs = (): Promise<PublicResult<FaqItem[]>> =>
  serverGet(
    PATHS.faq,
    FAQS.map((f) => ({ ...f, category: "" })),
    mapFaqs,
    60,
  );

/** Story page (blocks/team/timeline/suppliers). Demo: null -> sample UI. */
export const getStoryContent = (): Promise<PublicResult<StoryData | null>> =>
  serverGet<StoryData | null>(PATHS.story, null, mapStory, 60);

/**
 * Restaurant profile (name/phone/address/hours/walk-in wait/policies)
 * merged over the design constants. Demo: constants, labelled sample
 * wherever the UI shows a badge.
 */
export const getRestaurantProfile = (): Promise<PublicResult<RestaurantProfile>> =>
  serverGet(ENDPOINTS.restaurant, RESTAURANT, (d) => mapRestaurantProfile(d), 300);
