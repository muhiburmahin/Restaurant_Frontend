"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Panel, StatusBadge } from "@/features/admin/shared";
import {
  advanceOrder, fetchOrders, nextOrderStatus,
  ORDER_STATUS_LABELS, type OrderRow,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, TruncationNote, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";
import { moneyExact } from "@/lib/format";

/** Parallel-route slot: live orders panel with its own loading/error boundary. */
export default function OrdersSlot() {
  const { toast } = useToast();
  const orders = useAdminResource(fetchOrders);
  const [busy, setBusy] = useState<string | null>(null);

  if (orders.data === null && orders.error) {
    return <AdminError title="Live orders" message={orders.error} onRetry={orders.reload} />;
  }
  if (orders.data === null) return <AdminSkeleton title="Live orders" rows={3} />;

  const rows = orders.data.items;
  const live = rows.filter((o) => o.status !== "Completed" && o.status !== "Rejected");

  async function advance(o: OrderRow): Promise<void> {
    const nextRaw = nextOrderStatus(o);
    if (!nextRaw || busy) return;
    const nextLabel = ORDER_STATUS_LABELS[nextRaw];
    setBusy(o.backendId);
    try {
      const res = await advanceOrder(o, { ...o, status: nextLabel, rawStatus: nextRaw });
      orders.setData((list) => ({
        ...list,
        items: list.items.map((x) => (x.backendId === o.backendId ? res.data : x)),
      }));
      toast(`${o.code} moved to ${res.data.status}. Guest texted the update.`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title={`Live orders (${live.length} active)`}
      action={<Link href="/dashboard/orders" className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-text underline-offset-4 hover:underline">All orders →</Link>}>
      <SampleRow show={orders.isSample} />
      {rows.length === 0 ? (
        <p className="py-3 text-[15px] text-ink-muted">No orders yet — direct orders land here the second a guest checks out.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((o) => {
            const nextRaw = nextOrderStatus(o);
            const nextLabel = nextRaw ? ORDER_STATUS_LABELS[nextRaw] : null;
            return (
              <li key={o.backendId} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <p className="font-semibold">{o.code} · {o.type} · {moneyExact(o.total)}</p>
                  <p className="mt-0.5 break-words text-sm text-ink-muted">
                    {o.guestName} · placed {o.placedAt} · promised {o.promisedAt} ·{" "}
                    {o.items.map((i) => `${i.name} ×${i.qty}`).join(", ")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge status={o.status} />
                  {nextLabel && (
                    <Button size="sm" variant="secondary" disabled={busy !== null}
                      onClick={() => void advance(o)}>
                      Mark {nextLabel}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <TruncationNote shown={rows.length} total={orders.data.meta.total}
        hint="open All orders for the full list." />
    </Panel>
  );
}
