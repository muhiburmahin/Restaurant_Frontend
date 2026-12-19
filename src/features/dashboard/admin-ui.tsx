"use client";
import { CircleAlert } from "lucide-react";
import {
  useCallback, useEffect, useRef, useState, type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { SampleBadge, Skeleton } from "@/components/ui/misc";
import { Panel } from "@/features/admin/shared";
import { apiErrorMessage, type ApiResult } from "@/lib/api/client";

/**
 * Shared loading/error/sample states for dashboard-core pages, in the
 * current design language (Panel + Skeleton + SampleBadge). A
 * configured backend's real error (401/403/409/5xx/network) is shown
 * verbatim with a retry — never swapped for sample data.
 */

export interface AdminResource<T> {
  data: T | null;
  isSample: boolean;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (updater: (prev: T) => T) => void;
}

export function useAdminResource<T>(
  load: () => Promise<ApiResult<T>>,
  deps: readonly unknown[] = [],
): AdminResource<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });

  useEffect(() => {
    let cancelled = false;
    loadRef.current()
      .then((res) => {
        if (cancelled) return;
        setDataState(res.data);
        setIsSample(res.isSample);
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(apiErrorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, ...deps]);

  const reload = useCallback(() => { setLoading(true); setNonce((n) => n + 1); }, []);
  const setData = useCallback((updater: (prev: T) => T) => {
    setDataState((prev) => (prev === null ? prev : updater(prev)));
  }, []);

  return { data, isSample, loading, error, reload, setData };
}

/** Sample badge row — rendered only in demo mode. */
export function SampleRow({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-ink-muted">
      <SampleBadge /> Demo mode — connect the backend to see live data.
    </p>
  );
}

export function AdminSkeleton({ rows = 4, title }: { rows?: number; title?: string }) {
  return (
    <Panel title={title}>
      <div className="space-y-3" role="status" aria-label="Loading">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    </Panel>
  );
}

export function AdminError({
  message, onRetry, title,
}: { message: string; onRetry: () => void; title?: string }) {
  return (
    <Panel title={title}>
      <div className="flex flex-wrap items-start justify-between gap-4" role="alert">
        <p className="flex min-w-0 items-start gap-3 text-[15px]">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
          <span>{message}</span>
        </p>
        <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>
      </div>
    </Panel>
  );
}

/**
 * Render gate: skeleton while first loading, error panel (with
 * retry) on failure, otherwise children with the loaded data.
 */
export function AdminGate<T>({
  resource, title, rows, children,
}: {
  resource: AdminResource<T>;
  title?: string;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  if (resource.data === null && resource.loading) {
    return <AdminSkeleton title={title} rows={rows} />;
  }
  if (resource.data === null && resource.error) {
    return (
      <AdminError title={title} message={resource.error} onRetry={resource.reload} />
    );
  }
  if (resource.data === null) return <AdminSkeleton title={title} rows={rows} />;
  return <>{children(resource.data)}</>;
}

/** "Showing first 100 of N" note when a list page is truncated. */
export function TruncationNote({
  shown, total, hint = "refine with the status filters.",
}: { shown: number; total: number; hint?: string }) {
  if (total <= shown) return null;
  return (
    <p className="mt-3 text-sm text-ink-muted">
      Showing first {shown} of {total}{hint ? ` — ${hint}` : "."}
    </p>
  );
}
