"use client";
import { Panel, StatCard } from "@/features/admin/shared";
import { fetchSummary } from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { countLabel, moneyExact } from "@/lib/format";

/** Parallel-route slot: tonight's numbers, independent loading/error boundary. */
export default function StatsSlot() {
  const today = useAdminResource(() => fetchSummary("today"));
  const week = useAdminResource(() => fetchSummary("7d"));

  if (today.data === null && today.error) {
    return <AdminError message={today.error} onRetry={today.reload} />;
  }
  if (today.data === null) return <AdminSkeleton rows={6} />;

  const s = today.data;
  const hours = s.coversByDay.length > 1
    ? s.coversByDay
    : [{ label: "Tonight", covers: s.coversBooked }];
  const revenue = (week.data?.revenueByDay ?? s.revenueByDay).map((r) => ({
    label: r.label, value: r.value ?? 0, gated: r.value === null,
  }));
  const maxCovers = Math.max(1, ...hours.map((h) => h.covers));
  const maxRev = Math.max(1, ...revenue.map((r) => r.value));
  const gatedNote = "Needs the reports permission to view";
  const peak = hours.reduce((a, b) => (b.covers > a.covers ? b : a), hours[0]);

  return (
    <div className="space-y-6">
      <SampleRow show={today.isSample} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Covers booked" value={String(s.coversBooked)} note={`${s.coversSeated} seated · ${s.coversToArrive} still to arrive`} />
        <StatCard label="Direct orders today" value={String(s.ordersTotal)}
          note={s.directRevenue === null ? gatedNote : `${moneyExact(s.directRevenue)} · 0% marketplace commission`} tone="good" />
        <StatCard label="Revenue today" value={s.revenueToday === null ? "—" : moneyExact(s.revenueToday)}
          note={s.revenueToday === null ? gatedNote : "Dine-in + direct orders so far"} />
        <StatCard label="Waitlist" value={String(s.waitlistWaiting)} note="Guests waiting right now" tone="warn" />
        <StatCard label="Covers seated" value={String(s.coversSeated)} note="In the room right now" />
        <StatCard label="Covers to arrive" value={String(s.coversToArrive)} note="Confirmed + pending parties" />
        <StatCard label="New enquiries" value={String(s.newEnquiries)}
          note={s.overdueEnquiries ? `${s.overdueEnquiries} past the 4h reply SLA` : "All replied in time"} tone="warn" />
        <StatCard label="Gift cards sold today"
          value={s.giftCardsSold === null ? "—" : String(s.giftCardsSold)}
          note={s.giftCardsSoldValue === null ? gatedNote
            : `${moneyExact(s.giftCardsSoldValue)} sold · ${moneyExact(s.giftCardsRedeemedValue ?? 0)} redeemed`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={today.isSample ? "Covers by hour (tonight)" : "Covers booked (today)"}>
          <div className="flex items-end gap-2 sm:gap-3" role="img"
            aria-label={`Covers: ${hours.map((h) => `${h.label} ${h.covers}`).join(", ")}`}>
            {hours.map((h) => (
              <div key={h.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <span className="text-sm font-bold">{h.covers}</span>
                <div className="w-full max-w-12 rounded-t-md bg-primary" style={{ height: `${Math.max(8, (h.covers / maxCovers) * 110)}px` }} />
                <span className="text-[12.5px] text-ink-muted">{h.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            {today.isSample
              ? "Peak at 8 PM with 26 covers — pace the pass and hold two terrace tables for walk-ins."
              : `Peak ${peak.label} with ${countLabel(peak.covers, "cover")} booked — pace the pass and hold two terrace tables for walk-ins.`}
          </p>
        </Panel>

        <Panel title="Revenue this week">
          {week.data === null && week.error ? (
            <p className="text-[15px] text-error" role="alert">{week.error}</p>
          ) : (
            <>
              <div className="flex items-end gap-2 sm:gap-3" role="img"
                aria-label={`Revenue by day: ${revenue.map((r) => `${r.label} ${r.gated ? "hidden" : moneyExact(r.value)}`).join(", ")}`}>
                {revenue.map((r, i) => (
                  <div key={`${r.label}-${i}`} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <span className="text-[12px] font-bold">{r.gated ? "—" : r.value ? `$${Math.round(r.value / 100) / 10}k` : "—"}</span>
                    <div className={i === revenue.length - 1 ? "w-full max-w-12 rounded-t-md bg-secondary" : "w-full max-w-12 rounded-t-md bg-primary/70"}
                      style={{ height: `${r.value ? Math.max(8, (r.value / maxRev) * 110) : 4}px` }} />
                    <span className="text-[12.5px] text-ink-muted">{r.label}{today.isSample && r.label === "Mon" ? " (closed)" : ""}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                {s.financialsVisible
                  ? "Full detail in Reports."
                  : "Revenue figures need the reports permission — counts above are still live."}
              </p>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
