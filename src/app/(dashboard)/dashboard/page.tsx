"use client";
import { CircleAlert, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/misc";
import { BoundButton } from "@/components/ui/bound-button";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Panel, Toggle } from "@/features/admin/shared";
import {
  fetchChecklist, fetchRestaurantControls, fetchSummary,
  setWalkInWait, toggleChecklistItem, updateLocationSettings,
  type ChecklistItem, type RestaurantControls,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, useAdminResource,
} from "@/features/dashboard/admin-ui";
import type { DashboardAlertType } from "@/features/dashboard/admin-api";
import { apiErrorMessage } from "@/lib/api/client";
import { countLabel, durationMinutes, formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";

interface AlertLink { href: string; cta: string }
const ALERT_LINKS: Record<DashboardAlertType, AlertLink> = {
  RESERVATION: { href: "/dashboard/reservations", cta: "Review reservation" },
  ORDER: { href: "/dashboard/orders", cta: "Open orders" },
  ENQUIRY: { href: "/dashboard/enquiries", cta: "Open enquiries" },
  MENU: { href: "/dashboard/menu-management", cta: "Open 86 board" },
};

function headLine(localFrom: string): string {
  const d = new Date(`${localFrom}T12:00:00Z`);
  const label = Number.isNaN(d.getTime())
    ? "Friday, December 18, 2026"
    : d.toLocaleDateString("en-US", {
        weekday: "long", month: "long", day: "numeric", year: "numeric",
        timeZone: "UTC",
      });
  return `${label} · Dinner service 5:00 PM – 12:00 AM · Kitchen closes 11:00 PM`;
}

export default function DashboardPage() {
  const { toast } = useToast();
  const summary = useAdminResource(() => fetchSummary("today"));
  const checklist = useAdminResource(fetchChecklist);
  const controls = useAdminResource(fetchRestaurantControls);
  const [busy, setBusy] = useState<string | null>(null);

  const isSample = summary.isSample || checklist.isSample || controls.isSample;
  const items = checklist.data ?? [];
  const doneCount = items.filter((i) => i.doneToday).length;
  const alerts = summary.data?.alerts ?? [];
  const ctrl: RestaurantControls | null = controls.data;
  const wait = durationMinutes(ctrl?.walkInWaitMinutes ?? 0) ?? 0;

  async function guard(key: string, run: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(key);
    try {
      await run();
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  function changeWait(delta: number): void {
    if (!ctrl) return;
    const v = Math.min(120, Math.max(0, wait + delta));
    if (v === wait) return;
    void guard("wait", async () => {
      const res = await setWalkInWait(v);
      controls.setData((c) => ({ ...c, walkInWaitMinutes: res.data.walkInWaitMinutes }));
      toast(`Walk-in wait set to ${countLabel(res.data.walkInWaitMinutes, "minute")} everywhere.`);
    });
  }

  function changeToggle(
    key: "orderingEnabled" | "reservationsEnabled", value: boolean, label: string,
  ): void {
    if (!ctrl) return;
    void guard(key, async () => {
      const res = await updateLocationSettings(ctrl.locationId, { [key]: value }, ctrl);
      controls.setData(() => res.data);
      toast(`${label} turned ${value ? "On" : "Off"}.`);
    });
  }

  function changeChecklist(item: ChecklistItem, done: boolean): void {
    void guard(`check-${item.id}`, async () => {
      const res = await toggleChecklistItem(item, done);
      checklist.setData((list) =>
        list.map((i) => (i.id === item.id ? res.data : i)));
      const next = items.map((i) => (i.id === item.id ? res.data : i));
      toast(`Checklist ${next.filter((i) => i.doneToday).length}/${items.length} done.`);
    });
  }

  return (
    <div className="space-y-6">
      <AdminHead eyebrow="Owner dashboard" title="Tonight at Ember & Oak"
        line={headLine(summary.data?.localFrom ?? "2026-12-18")} />
      <SampleRow show={isSample} />

      <div className="grid gap-6 xl:grid-cols-2">
        {controls.data === null && controls.error ? (
          <AdminError title="Walk-in wait" message={controls.error} onRetry={controls.reload} />
        ) : controls.data === null ? (
          <AdminSkeleton title="Walk-in wait" rows={2} />
        ) : (
          <Panel title="Walk-in wait">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-display text-4xl font-semibold" aria-live="polite">{formatMinutes(wait)}</p>
                <p className="mt-1 max-w-sm text-sm text-ink-muted">
                  One setting feeds the homepage, Visit page and mobile sticky bar —
                  change it here and guests see the new wait everywhere.
                </p>
              </div>
              <div className="flex items-center gap-2" role="group" aria-label="Adjust walk-in wait in 5 minute steps">
                <BoundButton aria-label="5 minutes less" atBound={wait <= 0 || busy !== null}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line hover:border-gold-text aria-disabled:opacity-50"
                  onClick={() => changeWait(-5)}>
                  <Minus className="size-4" aria-hidden /></BoundButton>
                <BoundButton aria-label="5 minutes more" atBound={wait >= 120 || busy !== null}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line hover:border-gold-text aria-disabled:opacity-50"
                  onClick={() => changeWait(5)}>
                  <Plus className="size-4" aria-hidden /></BoundButton>
              </div>
            </div>
            <p className="mt-3 rounded-md bg-surface/70 px-4 py-2.5 text-sm">Guest preview: “Walk-ins welcome — about a {wait}-minute wait right now.”</p>
          </Panel>
        )}

        {summary.data === null && summary.error ? (
          <AdminError title="Needs attention" message={summary.error} onRetry={summary.reload} />
        ) : summary.data === null ? (
          <AdminSkeleton title="Needs attention" rows={3} />
        ) : (
          <Panel title={`Needs attention (${alerts.length})`}>
            {alerts.length === 0 ? (
              <p className="text-[15px] text-ink-muted">
                Nothing flagged — no large parties or allergy notes need attention right now.
              </p>
            ) : (
              <ul className="space-y-3">
                {alerts.map((a) => {
                  const link = ALERT_LINKS[a.type];
                  return (
                    <li key={a.id} className="flex items-start gap-3">
                      <CircleAlert className={cn("mt-0.5 size-5 shrink-0", a.severity === "high" ? "text-error" : "text-warning")} aria-hidden />
                      <div className="min-w-0">
                        <p className="text-[15px]">{a.message}</p>
                        <Link href={link.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-text underline-offset-4 hover:underline">{link.cta} →</Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        )}

        {controls.data === null && controls.error ? (
          <AdminError title="Owner on/off controls" message={controls.error} onRetry={controls.reload} />
        ) : controls.data === null ? (
          <AdminSkeleton title="Owner on/off controls" rows={3} />
        ) : (
          <Panel title="Owner on/off controls">
            <Toggle label="Online ordering" note="Pickup and delivery checkout on the guest site."
              checked={ctrl!.orderingEnabled && !ctrl!.orderingPaused}
              onChange={(v) => changeToggle("orderingEnabled", v, "Online ordering")} />
            <Toggle label="Online reservations" note="Table booking and waitlist joins on the guest site."
              checked={ctrl!.reservationsEnabled}
              onChange={(v) => changeToggle("reservationsEnabled", v, "Online reservations")} />
            <div className="mt-3 space-y-2 rounded-md bg-surface/70 px-4 py-3 text-sm" aria-live="polite">
              <p>Guest preview — ordering: {ctrl!.orderingEnabled && !ctrl!.orderingPaused
                ? "“Order direct — 0% marketplace commission, kitchen closes 10:30 PM.”"
                : "“Online ordering is paused. Call (555) 014-2900 and we will take your order by phone.”"}</p>
              <p>Guest preview — reservations: {ctrl!.reservationsEnabled
                ? "“Book a table — parties of 6+ need a $25/guest deposit hold.”"
                : "“Online booking is paused tonight. Join the walk-in waitlist at the door or call (555) 014-2900.”"}</p>
            </div>
          </Panel>
        )}

        {checklist.data === null && checklist.error ? (
          <AdminError title="Service checklist" message={checklist.error} onRetry={checklist.reload} />
        ) : checklist.data === null ? (
          <AdminSkeleton title="Service checklist" rows={5} />
        ) : (
          <Panel title={`Service checklist (${doneCount}/${items.length} done)`}>
            {items.length === 0 ? (
              <p className="text-[15px] text-ink-muted">No checklist items yet for today.</p>
            ) : (
              <ul className="space-y-1">
                {items.map((item) => (
                  <li key={item.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
                      <input type="checkbox" checked={item.doneToday} aria-disabled={busy !== null || undefined}
                        aria-busy={busy !== null || undefined}
                        className={`size-5 shrink-0 accent-[#7a5a1e] ${busy !== null ? "cursor-not-allowed opacity-60" : ""}`}
                        onChange={(e) => { if (busy !== null) return; changeChecklist(item, e.target.checked); }} />
                      <span className={item.doneToday ? "text-ink-muted line-through" : ""}>
                        {item.label}
                        {item.doneToday && item.doneBy ? ` — ${item.doneBy}` : ""}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm text-ink-muted">
              <Badge tone="dark">Owner role</Badge>
              Deny-by-default: staff see only the modules and actions you grant in Settings → Staff roles.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}
