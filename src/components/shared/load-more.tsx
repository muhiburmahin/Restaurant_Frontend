"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/api/client";
import {
  PAGE_LIMIT, dedupeAppend, hasMore as pagerHasMore, loadNextPage,
  type PageSlice, type PagerState,
} from "@/lib/pagination";

/**
 * Load-more for capped (first-100) lists, in the current design
 * language: the existing secondary Button (min-h-11 = 44px target),
 * ink-muted count line, error text token. No new visual design.
 *
 * The list owner keeps its rows in its own state (AdminResource or
 * useState); this hook only tracks page/loading/error/exhausted and
 * hands merged rows back through onAppend, so mutations, filters
 * and sorting in the owner keep working on the full loaded set.
 * fetchPage must reuse the exact page-1 params (sort/search/filter)
 * with only `page` changed.
 *
 * Demo mode: pass enabled=false (sample) — total equals the sample
 * length, so nothing renders and nothing is fetched.
 */
export interface UseLoadMore {
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  exhausted: boolean;
  loadMore: () => Promise<void>;
}

export function useLoadMore<T>(opts: {
  items: T[];
  total: number;
  /** False in demo/sample mode: no button, no fetch. */
  enabled: boolean;
  fetchPage: (page: number) => Promise<PageSlice<T>>;
  getId: (item: T) => string;
  /** Receives the deduped merged rows + refreshed backend total. */
  onAppend: (items: T[], total: number, page: number) => void;
  /** Change when the underlying query changes (filter/search/tab). */
  resetKey?: string | number;
}): UseLoadMore {
  const { items, total, enabled, resetKey } = opts;
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const optsRef = useRef(opts);
  useEffect(() => { optsRef.current = opts; });

  // Query changed (filter/search/tab): start paging over. Adjusted
  // during render (React's recommended alternative to an effect).
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setPage(1); setError(null); setExhausted(false);
  }
  // Owner replaced a deep-paged list with a fresh first page
  // (reload/retry): our page counter no longer matches the rows on
  // screen, so reset instead of skipping a page on the next load.
  const [prevLength, setPrevLength] = useState(items.length);
  if (prevLength !== items.length) {
    if (page > 1 && prevLength > PAGE_LIMIT && items.length <= PAGE_LIMIT) {
      setPage(1); setError(null); setExhausted(false);
    }
    setPrevLength(items.length);
  }

  const hasMore = enabled && pagerHasMore({ items, total, exhausted });

  const loadMore = useCallback(async () => {
    const o = optsRef.current;
    if (!o.enabled || loading) return;
    const state: PagerState<T> = {
      items: o.items, total: o.total, page, loading: false,
      error: null, exhausted,
    };
    if (!pagerHasMore(state)) return;
    setLoading(true);
    setError(null);
    const next = await loadNextPage(state, o.fetchPage, o.getId, apiErrorMessage);
    setLoading(false);
    if (next.error) {
      // Existing rows stay exactly as they were; retry hits the
      // same page because `page` was not advanced.
      setError(next.error);
      return;
    }
    setPage(next.page);
    setExhausted(next.exhausted);
    o.onAppend(next.items, next.total, next.page);
  }, [loading, page, exhausted]);

  return { loading, error, hasMore, exhausted, loadMore };
}

/**
 * Count line + Load more button replacing TruncationNote on
 * converted lists. Renders nothing in demo mode / when the whole
 * list already fits on page 1. The count is an aria-live status so
 * appended rows are announced; when the last page lands and the
 * button unmounts, focus moves to the status line instead of
 * dropping to <body>.
 */
export function LoadMore({
  shown, total, label, pager,
}: {
  shown: number;
  total: number;
  /** Plural noun, e.g. "reservations". */
  label: string;
  pager: UseLoadMore;
}) {
  const statusRef = useRef<HTMLParagraphElement>(null);
  const wasLoading = useRef(false);
  const { loading, error, hasMore, loadMore } = pager;

  useEffect(() => {
    if (wasLoading.current && !loading && !hasMore) {
      // End of list reached via the button: keep keyboard focus
      // in context rather than losing it when the button unmounts.
      statusRef.current?.focus({ preventScroll: true });
    }
    wasLoading.current = loading;
  }, [loading, hasMore]);

  if (!hasMore && !error && shown >= total) {
    // Fully loaded. Only worth a line when paging actually happened
    // (total beyond one page); demo/short lists stay untouched.
    if (total <= PAGE_LIMIT) return null;
    return (
      <p ref={statusRef} tabIndex={-1} role="status"
        className="mt-3 text-sm text-ink-muted">
        Showing all {shown} {label}.
      </p>
    );
  }
  if (!hasMore && !error && total <= PAGE_LIMIT) return null;

  return (
    <div className="mt-3">
      <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite"
        className="text-sm text-ink-muted">
        Showing {shown} of {total} {label}.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-error">
          {error} The {label} already loaded are unchanged.
        </p>
      )}
      {hasMore && (
        <Button size="sm" variant="secondary" className="mt-3 min-h-11"
          loading={loading} onClick={() => void loadMore()}
          aria-label={`Load more ${label}`}>
          {error ? "Try again" : `Load more ${label}`}
        </Button>
      )}
    </div>
  );
}

export { dedupeAppend };
