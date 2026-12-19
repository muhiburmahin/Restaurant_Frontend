import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

/**
 * Route loading skeletons (app/**\/loading.tsx).
 *
 * Shapes mirror the real pages so content swaps in without layout shift:
 * AdminHead/PageHeader, StatCard, Panel and Card all use the same tokens
 * (border-line, bg-surface/60, rounded-lg) as the components they stand in
 * for. The shimmer itself is the existing `.skeleton` class, which already
 * stops under prefers-reduced-motion (global.css). Server-safe: no hooks,
 * so loading boundaries stay static shells.
 */

function Busy({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** AdminHead / PageHeader shape: eyebrow, display title, muted line, action. */
export function PageHeaderSkeleton() {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="mt-3 h-9 w-72 max-w-full sm:h-10" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-11 w-36 rounded-full" />
    </div>
  );
}

/** StatCard shape (features/admin/shared). */
export function StatCardSkeleton() {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface/60 p-4 shadow-sm">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-2 h-7 w-20" />
      <Skeleton className="mt-2 h-3.5 w-32 max-w-full" />
    </div>
  );
}

/** Panel shape (features/admin/shared) with list/table rows inside. */
export function PanelSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-line bg-surface/60 p-5 shadow-sm sm:p-6", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-9 w-28 rounded-full" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3.5 w-1/3" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Dashboard home + every /dashboard/* section (one boundary at
 * dashboard/loading.tsx wraps the nested segments). Sections share the
 * header → stats → panels rhythm, so one honest shape fits all of them.
 */
export function DashboardSkeleton() {
  return (
    <Busy label="Loading dashboard" className="space-y-6">
      <PageHeaderSkeleton />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <StatCardSkeleton key={i} />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <PanelSkeleton rows={4} />
        <PanelSkeleton rows={4} />
      </div>
      <PanelSkeleton rows={5} />
    </Busy>
  );
}

/** /account: header, side tab rail (240px on lg), content panels. */
export function AccountSkeleton() {
  return (
    <Busy label="Loading your account" className="container-x py-10 sm:py-14">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-3 h-10 w-64 max-w-full" />
          <Skeleton className="mt-3 h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-[240px_1fr]">
        <div className="flex gap-2 overflow-hidden pb-1 lg:flex-col">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-36 shrink-0 rounded-md lg:w-full" />
          ))}
        </div>
        <div className="min-w-0 space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => <StatCardSkeleton key={i} />)}
          </div>
          <PanelSkeleton rows={4} />
        </div>
      </div>
    </Busy>
  );
}

/** Dark PageHero band shared by the public data pages. */
export function PublicHeroSkeleton({ eyebrow }: { eyebrow: string }) {
  return (
    <section className="on-dark bg-secondary text-on-dark">
      <div className="container-x py-14 sm:py-20">
        <p className="eyebrow">{eyebrow}</p>
        <Skeleton className="mt-4 h-10 w-[28rem] max-w-full sm:h-12" />
        <Skeleton className="mt-4 h-5 w-96 max-w-full" />
        <Skeleton className="mt-2 h-5 w-64 max-w-full" />
      </div>
    </section>
  );
}

/** Card grid used by menu / gallery / events / private dining. */
export function CardGridSkeleton({ cards = 6, aspect = "aspect-[4/3]" }: { cards?: number; aspect?: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className={cn(aspect, "w-full")} />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ))}
    </div>
  );
}

/** Public data page: hero band + card-grid section. */
export function PublicCardsSkeleton({ eyebrow, label }: { eyebrow: string; label: string }) {
  return (
    <Busy label={label}>
      <PublicHeroSkeleton eyebrow={eyebrow} />
      <section className="container-x py-12 sm:py-16">
        <CardGridSkeleton />
      </section>
    </Busy>
  );
}

/** Public form page (reservations / waitlist): hero band + centred form card. */
export function PublicFormSkeleton({ eyebrow, label }: { eyebrow: string; label: string }) {
  return (
    <Busy label={label}>
      <PublicHeroSkeleton eyebrow={eyebrow} />
      <section className="container-x py-12 sm:py-16">
        <div className="mx-auto max-w-3xl space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-44 rounded-full" />
        </div>
      </section>
    </Busy>
  );
}

/** Detail page (dish / gallery image): image beside text, cards below. */
export function PublicDetailSkeleton({ label }: { label: string }) {
  return (
    <Busy label={label} className="container-x py-10 sm:py-14">
      <Skeleton className="h-4 w-40" />
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-2">
        <Skeleton className="aspect-[4/3] w-full" />
        <div className="space-y-4">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-5/6" />
          <Skeleton className="h-12 w-48 rounded-full" />
          <div className="grid gap-4 pt-2 sm:grid-cols-2">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </div>
      <div className="mt-14">
        <Skeleton className="h-8 w-56" />
        <div className="mt-6">
          <CardGridSkeleton cards={3} />
        </div>
      </div>
    </Busy>
  );
}
