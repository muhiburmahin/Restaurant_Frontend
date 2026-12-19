"use client";
import { Printer, ShoppingBag } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextArea } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Cell, FilterTabs, Panel, StatusBadge, Toggle } from "@/features/admin/shared";
import {
  advanceOrder, cancelOrder, fetchOrders, fetchRestaurantControls,
  fetchSummary, nextOrderStatus, updateLocationSettings,
  ORDER_STATUS_LABELS, type BackendOrderStatus, type OrderRow,
  type OrderStatusLabel,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";
import { moneyExact } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { cn } from "@/lib/utils";

const FLOW: readonly OrderStatusLabel[] = [
  "New", "Accepted", "Preparing", "Ready", "Out for delivery", "Completed",
];
type Filter = "All" | Exclude<OrderStatusLabel, "Out for delivery">;
const FILTERS = [
  "All", "New", "Accepted", "Preparing", "Ready", "Completed", "Rejected",
] as const satisfies readonly Filter[];
const REASONS = [
  "Kitchen at capacity", "Dish sold out (86'd)", "Outside delivery area",
  "Guest unreachable", "Duplicate order",
] as const;
type RejectReason = (typeof REASONS)[number];
const isRejectReason = (v: string): v is RejectReason =>
  REASONS.some((reason) => reason === v);
const RAW_BY_LABEL: Record<Exclude<Filter, "All">, readonly BackendOrderStatus[]> = {
  New: ["NEW"], Accepted: ["ACCEPTED"], Preparing: ["PREPARING"],
  Ready: ["READY", "OUT_FOR_DELIVERY"],
  Completed: ["DELIVERED", "COLLECTED"], Rejected: ["CANCELLED"],
};

export default function AdminOrdersPage() {
  const { toast } = useToast();
  const ordersRes = useAdminResource(fetchOrders);
  const controls = useAdminResource(fetchRestaurantControls);
  const summary = useAdminResource(() => fetchSummary("today"));
  const [filter, setFilter] = useState<Filter>("All");
  const [reject, setReject] = useState<OrderRow | null>(null);
  const [reason, setReason] = useState<RejectReason | "">("");
  const [reasonNote, setReasonNote] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | null>(null);

  const orders = useMemo(() => ordersRes.data?.items ?? [], [ordersRes.data]);
  const ordersPager = useLoadMore({
    items: orders, total: ordersRes.data?.meta.total ?? orders.length,
    enabled: !ordersRes.isSample && ordersRes.data !== null,
    fetchPage: async (page) => {
      const r = await fetchOrders(page);
      return { items: r.data.items, total: r.data.meta.total };
    },
    getId: (o) => o.backendId,
    onAppend: (items, total, page) => ordersRes.setData((list) => ({
      ...list, items, meta: { ...list.meta, total, page },
    })),
  });
  const paused = controls.data?.orderingPaused ?? false;
  const counts = useMemo(() => {
    const facet = ordersRes.data?.statusCounts ?? {};
    const countFor = (label: Exclude<Filter, "All">): number => {
      const raws: readonly string[] = RAW_BY_LABEL[label];
      return Object.keys(facet).length
        ? raws.reduce((s, raw) => s + (facet[raw] ?? 0), 0)
        : orders.filter((o) => raws.includes(o.rawStatus)).length;
    };
    const c: Record<Filter, number> = {
      All: ordersRes.data?.meta.total ?? orders.length,
      New: countFor("New"), Accepted: countFor("Accepted"),
      Preparing: countFor("Preparing"), Ready: countFor("Ready"),
      Completed: countFor("Completed"), Rejected: countFor("Rejected"),
    };
    return c;
  }, [ordersRes.data, orders]);
  const shown = filter === "All" ? orders
    : orders.filter((o) => {
        const raws: readonly string[] = RAW_BY_LABEL[filter];
        return raws.includes(o.rawStatus);
      });
  const active = orders.filter((o) =>
    !["Completed", "Rejected"].includes(o.status));

  function replace(row: OrderRow): void {
    ordersRes.setData((list) => ({
      ...list,
      items: list.items.map((x) => (x.backendId === row.backendId ? row : x)),
    }));
  }

  async function advance(o: OrderRow): Promise<void> {
    const nextRaw = nextOrderStatus(o);
    if (!nextRaw || busy) return;
    const to = ORDER_STATUS_LABELS[nextRaw];
    setBusy(o.backendId);
    try {
      const res = await advanceOrder(o, { ...o, status: to, rawStatus: nextRaw });
      replace(res.data);
      toast(`${o.code} → ${res.data.status}. ${res.data.status === "Ready" ? (o.type === "Pickup" ? "Guest texted: ready for pickup, code " + (res.data.pickupCode ?? o.code.slice(-4)) + "." : "Driver assigned; guest texted the ETA.") : "Guest texted the update."}`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function doReject(): Promise<void> {
    if (!reject || busy) return;
    if (!reason) {
      setReasonError("Choose a reason — the guest sees it and it lands on the refund record.");
      document.getElementById("reject-reason")?.focus(); return;
    }
    const fullReason = reasonNote.trim() ? `${reason} — ${reasonNote.trim()}` : reason;
    setBusy(reject.backendId);
    try {
      const res = await cancelOrder(reject, fullReason, {
        ...reject, status: "Rejected", rawStatus: "CANCELLED", paymentStatus: "Refunded",
      });
      replace(res.data);
      toast(`${reject.code} rejected (${reason}). ${moneyExact(reject.total)} refunded to the original card; guest texted.`);
      setReject(null); setReason(""); setReasonNote(""); setReasonError(undefined);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function togglePaused(v: boolean): Promise<void> {
    const ctrl = controls.data;
    if (!ctrl || busy) return;
    setBusy("pause");
    try {
      const res = await updateLocationSettings(
        ctrl.locationId, { orderingPaused: v }, ctrl);
      controls.setData(() => res.data);
      toast(v ? "Online ordering paused. Guests see the phone-order message." : "Online ordering resumed.");
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  const headLine = summary.data && !summary.isSample
    ? `${summary.data.ordersTotal} direct orders today${summary.data.directRevenue === null ? "" : ` · ${moneyExact(summary.data.directRevenue)}`} · 0% marketplace commission.`
    : `${RESTAURANT.directOrdersToday} direct orders today · ${moneyExact(RESTAURANT.directRevenueToday)} · 0% marketplace commission.`;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Orders" title="Direct order pipeline" line={headLine} />
      <SampleRow show={ordersRes.isSample || controls.isSample} />

      {controls.data === null && controls.error ? (
        <AdminError title="Ordering switch" message={controls.error} onRetry={controls.reload} />
      ) : controls.data === null ? (
        <AdminSkeleton title="Ordering switch" rows={2} />
      ) : (
        <Panel title="Ordering switch">
          <Toggle label="Pause online ordering" note="Stops new pickup/delivery checkout instantly; in-flight orders continue."
            checked={paused} onChange={(v) => void togglePaused(v)} />
          <p className="mt-2 rounded-md bg-surface/70 px-4 py-3 text-sm" aria-live="polite">
            Guest preview: {paused
              ? <>“Online ordering is paused right now — call <strong>{RESTAURANT.phone}</strong> and we&apos;ll take your order by phone. Kitchen closes {RESTAURANT.kitchenCloseTime}.”</>
              : <>“Order direct — 0% marketplace commission. Kitchen closes {RESTAURANT.kitchenCloseTime}; pickup in ~25 min.”</>}
          </p>
        </Panel>
      )}

      <FilterTabs label="Filter orders by status" value={filter} onChange={setFilter}
        tabs={FILTERS.map((id) => ({ id, label: id, count: counts[id] }))} />

      {active.length > 0 && (
        <section aria-label="Kitchen ticket strip" className="on-dark rounded-lg border border-line-dark bg-secondary p-4 text-on-dark">
          <p className="eyebrow">Kitchen tickets · {active.length} on the pass</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {active.map((o) => (
              <span key={o.backendId} className="rounded-md bg-secondary-soft px-3 py-2 text-sm">
                <strong className="text-primary-on-dark">{o.code}</strong> · {o.type} · due {o.promisedAt} · {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}
              </span>
            ))}
          </div>
        </section>
      )}

      {ordersRes.data === null && ordersRes.error ? (
        <AdminError message={ordersRes.error} onRetry={ordersRes.reload} />
      ) : ordersRes.data === null ? (
        <AdminSkeleton rows={5} />
      ) : (
        <Panel title={`${filter} orders (${shown.length})`}>
          {shown.length === 0 ? (
            <EmptyState icon={<ShoppingBag className="size-8" aria-hidden />}
              title={filter === "All" ? "No orders yet" : `No ${filter.toLowerCase()} orders`}
              line="Direct orders land here the second a guest checks out — no marketplace in between."
              action={filter !== "All"
                ? <Button size="sm" variant="secondary" onClick={() => setFilter("All")}>Show all orders</Button>
                : undefined} />
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((o) => {
                const flow = o.type === "Delivery" ? FLOW : FLOW.filter((s) => s !== "Out for delivery");
                const step = flow.findIndex((s) => s === o.status);
                const nextRaw = nextOrderStatus(o);
                const nextLabel = nextRaw ? ORDER_STATUS_LABELS[nextRaw] : null;
                return (
                  <li key={o.backendId} className="space-y-3 py-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display text-xl font-semibold">{o.code} · {o.type} · {moneyExact(o.total)}</p>
                        <p className="break-words text-sm text-ink-muted">{o.guestName} · placed {o.placedAt} · promised {o.promisedAt} · {o.items.map((i) => `${i.name} ×${i.qty}`).join(", ")}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={o.paymentStatus === "Paid" ? "success" : "error"}>{o.paymentStatus}</Badge>
                        <StatusBadge status={o.status} />
                      </div>
                    </div>

                    {step >= 0 && (
                      <ol className="flex flex-wrap items-center gap-1.5" aria-label={`Progress: ${o.status}`}>
                        {flow.map((s, i) => (
                          <li key={s} className="flex items-center gap-1.5">
                            <span className={cn("inline-flex min-h-8 items-center rounded-full px-3 text-[13px] font-semibold",
                              i < step ? "bg-success/15 text-success" : i === step ? "bg-secondary text-on-dark" : "bg-surface text-ink-muted")}>
                              {i < step ? "✓ " : ""}{s}
                            </span>
                            {i < flow.length - 1 && <span aria-hidden className="text-ink-muted">→</span>}
                          </li>
                        ))}
                      </ol>
                    )}

                    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                      <Cell label="Subtotal">{moneyExact(o.subtotal)}</Cell>
                      <Cell label="Promo / gift">{o.promo + o.giftApplied > 0 ? `−${moneyExact(o.promo + o.giftApplied)}` : moneyExact(0)}</Cell>
                      <Cell label="Tax / tip">{moneyExact(o.tax)} / {moneyExact(o.tip)}</Cell>
                      <Cell label={o.type === "Pickup" ? "Pickup code" : "Driver"}>{o.type === "Pickup" ? (o.pickupCode ?? o.code.slice(-4)) : o.driverName ?? (o.status === "Ready" || o.status === "Out for delivery" ? "Assigned · ETA texted" : "Assigns at Ready")}</Cell>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {nextLabel && (
                        <Button size="sm" disabled={busy !== null} onClick={() => void advance(o)}>Mark {nextLabel}</Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => toast(`Kitchen ticket ${o.code} sent to the pass printer (demo).`)}>
                        <Printer className="size-4" aria-hidden /> Print ticket
                      </Button>
                      {o.status !== "Completed" && o.status !== "Rejected" && (
                        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => { setReject(o); setReason(""); setReasonError(undefined); }}>
                          Reject &amp; refund
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <LoadMore shown={orders.length} total={ordersRes.data.meta.total}
            label="orders" pager={ordersPager} />
        </Panel>
      )}

      {reject && (
        <Modal title={`Reject & refund ${reject.code}?`} onClose={() => setReject(null)}>
          <div className="space-y-4">
            <p className="text-ink-muted">{reject.guestName} · {reject.type} · {moneyExact(reject.total)} paid. Rejecting refunds the full {moneyExact(reject.total)} to the original card and texts the guest your reason.</p>
            <Field id="reject-reason" label="Reason (guest sees this)" required error={reasonError}>
              <SelectInput id="reject-reason" value={reason} error={reasonError}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === "" || isRejectReason(value)) setReason(value);
                  }}>
                <option value="">Choose a reason…</option>
                {REASONS.map((r) => <option key={r}>{r}</option>)}
              </SelectInput>
            </Field>
            <Field id="reject-note" label="Note to guest" optional>
              <TextArea id="reject-note" value={reasonNote} onChange={(e) => setReasonNote(e.target.value)}
                placeholder="Sorry — the hearth is at capacity. Please call us and we'll fit you in." />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={busy !== null} onClick={() => void doReject()}>Reject &amp; refund {moneyExact(reject.total)}</Button>
              <Button variant="secondary" onClick={() => setReject(null)}>Keep order</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
