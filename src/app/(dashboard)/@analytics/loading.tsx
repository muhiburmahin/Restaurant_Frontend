import { Skeleton } from "@/components/ui/misc";
export default function SlotLoading() {
  return (
    <div role="status" aria-busy="true" className="rounded-lg border border-line bg-surface/50 p-6">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-6 w-40" />
      <div className="mt-4 space-y-3"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
    </div>
  );
}
