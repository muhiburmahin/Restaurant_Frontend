"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { Panel, StatusBadge } from "@/features/admin/shared";
import {
  fetchReservations, fetchWaitlist, waitlistAction, type WaitlistRow,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, TruncationNote, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";

/** Parallel-route slot: next reservations + waitlist, own loading/error boundary. */
export default function ReservationsSlot() {
  const { toast } = useToast();
  const reservations = useAdminResource(() => fetchReservations());
  const waitlist = useAdminResource(fetchWaitlist);
  const [busy, setBusy] = useState<string | null>(null);

  if (reservations.data === null && reservations.error) {
    return <AdminError title="Next reservations" message={reservations.error} onRetry={reservations.reload} />;
  }
  if (reservations.data === null) return <AdminSkeleton title="Next reservations" rows={3} />;

  const next = reservations.data.items.filter((r) =>
    r.status === "Confirmed" || r.status === "Pending" || r.status === "Seated");
  const queue = waitlist.data?.items ?? [];

  async function notify(w: WaitlistRow): Promise<void> {
    if (busy) return;
    setBusy(w.backendId);
    try {
      const res = await waitlistAction(w, "notify", {
        ...w, status: "Notified — 10-min hold", rawStatus: "NOTIFIED",
      });
      waitlist.setData((list) => ({
        ...list,
        items: list.items.map((x) => (x.backendId === w.backendId ? res.data : x)),
      }));
      toast(`${w.name} texted: table ready, held for 10 minutes.`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title={`Next reservations (${next.length})`}
      action={<Link href="/dashboard/reservations" className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-text underline-offset-4 hover:underline">Reservation book →</Link>}>
      <SampleRow show={reservations.isSample || waitlist.isSample} />
      {next.length === 0 ? (
        <p className="py-3 text-[15px] text-ink-muted">No upcoming reservations in the book.</p>
      ) : (
        <ul className="divide-y divide-line">
          {next.map((r) => (
            <li key={r.backendId} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div className="min-w-0">
                <p className="break-words font-semibold">{r.time} · {r.guestName} · party of {r.partySize}</p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {r.code} · {r.area}{r.occasion ? ` · ${r.occasion}` : ""}{r.allergyNote ? ` · Allergy: ${r.allergyNote}` : ""} · Deposit: {r.depositStatus}
                </p>
              </div>
              <StatusBadge status={r.status} />
            </li>
          ))}
        </ul>
      )}

      <TruncationNote shown={reservations.data.items.length} total={reservations.data.meta.total}
        hint="open the Reservation book for the full list." />
      <h3 className="mt-5 font-display text-lg font-semibold">Waitlist queue ({queue.length})</h3>
      {waitlist.data === null && waitlist.error ? (
        <p className="mt-2 text-[15px] text-error" role="alert">
          {waitlist.error}{" "}
          <button className="font-semibold underline underline-offset-4" onClick={waitlist.reload}>Try again</button>
        </p>
      ) : queue.length === 0 ? (
        <p className="mt-2 text-[15px] text-ink-muted">Nobody waiting right now.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {queue.map((w) => (
            <li key={w.backendId} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="min-w-0 text-[15px]">
                <strong>#{w.position} {w.name}</strong> · party of {w.partySize} · quoted {w.quotedWait}{" "}
                <Badge tone={w.status.startsWith("Notified") ? "gold" : "warning"}>{w.status}</Badge>
              </p>
              {w.rawStatus === "WAITING" && (
                <Button size="sm" variant="secondary" disabled={busy !== null}
                  onClick={() => void notify(w)}>Notify</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {waitlist.data && waitlist.data.meta.total > 100 && (
        <TruncationNote shown={queue.length} total={waitlist.data.meta.total}
          hint="the queue is capped at the first 100 entries." />
      )}
    </Panel>
  );
}
