/**
 * Load-more pagination core (push #3, worker 4).
 *
 * Backend truth (OpenAPI, apps/api): every list endpoint accepts
 * ?page&limit (limit <= 100) plus sort/search/filters and returns
 * data:{ items, meta:{ page, limit, total } }. There is no cursor.
 * Pages fetch page 1 as before; "Load more" appends page 2, 3, ...
 * with the same sort/filter/search params, deduped by id so a row
 * that shifted between pages (new reservation/order inserted at the
 * top) is never shown twice.
 *
 * This module is framework-free so the append/dedupe/error/end
 * behaviour is unit-testable with a mocked fetchPage. The React
 * binding lives in src/components/shared/load-more.tsx.
 *
 * Demo mode never reaches here: sample totals equal the sample
 * length, so hasMore is false and no button renders — no fake
 * pagination over sample data.
 */

/** Backend list page size used everywhere (limit <= 100). */
export const PAGE_LIMIT = 100;

export interface PageSlice<T> {
  items: T[];
  /** Backend meta.total for the (filtered) list (see Paginated<T>). */
  total: number;
  /** Backend meta.page / meta.limit when the caller has them. */
  page?: number;
  limit?: number;
}

export interface PagerState<T> {
  items: T[];
  total: number;
  /** Last page successfully loaded (1 = initial page). */
  page: number;
  loading: boolean;
  error: string | null;
  /** True once a page came back empty/short or everything is shown. */
  exhausted: boolean;
}

export function initialPager<T>(items: T[], total: number): PagerState<T> {
  return {
    items, total, page: 1, loading: false, error: null,
    exhausted: items.length >= total,
  };
}

/** More rows exist on the server than are currently shown. */
export function hasMore<T>(state: Pick<PagerState<T>, "items" | "total" | "exhausted">): boolean {
  return !state.exhausted && state.items.length < state.total;
}

/**
 * Append incoming rows, skipping ids already present (and duplicates
 * within the incoming page itself). Existing row objects win, so
 * local edits/mutations on already-shown rows are preserved.
 */
export function dedupeAppend<T>(
  existing: T[],
  incoming: T[],
  getId: (item: T) => string,
): { items: T[]; added: number } {
  const seen = new Set(existing.map(getId));
  const fresh: T[] = [];
  for (const item of incoming) {
    const id = getId(item);
    if (seen.has(id)) continue;
    seen.add(id);
    fresh.push(item);
  }
  return { items: fresh.length ? [...existing, ...fresh] : existing, added: fresh.length };
}

/**
 * Fetch and append the next page. Pure with respect to `state`:
 * - no-op (same state) while loading or when nothing more exists;
 * - on success: deduped append, total refreshed from meta, page
 *   advanced, exhausted when all rows are shown or the page was
 *   empty (rows deleted server-side between pages);
 * - on failure: existing rows, page and total are kept untouched
 *   and `error` carries the message, so retry refetches the same
 *   page. A configured backend's real error is never masked.
 */
export async function loadNextPage<T>(
  state: PagerState<T>,
  fetchPage: (page: number) => Promise<PageSlice<T>>,
  getId: (item: T) => string,
  errorMessage: (error: unknown) => string = (e) =>
    e instanceof Error ? e.message : "Could not load more. Please try again.",
): Promise<PagerState<T>> {
  if (state.loading || !hasMore(state)) return state;
  const nextPage = state.page + 1;
  try {
    const slice = await fetchPage(nextPage);
    const { items } = dedupeAppend(state.items, slice.items, getId);
    const total = Math.max(slice.total, items.length);
    return {
      items,
      total,
      page: nextPage,
      loading: false,
      error: null,
      exhausted: slice.items.length === 0 || items.length >= total,
    };
  } catch (error) {
    return { ...state, loading: false, error: errorMessage(error) };
  }
}
