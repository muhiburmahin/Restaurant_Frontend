"use client";
import { Phone, Plus } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Cell, FilterTabs, Panel, StatusBadge, focusFirstInvalid, tdCls, thCls } from "@/features/admin/shared";
import {
  createAdminReservation, fetchReservations, fetchWaitlist,
  setReservationStatus, waitlistAction, RESERVATION_STATUS_RAW,
  type ReservationRow, type ReservationStatusLabel, type WaitlistRow,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";
import { confirmationCode, countLabel, formatCountdown, formatPhone, holdRemainingSeconds, money, moneyExact, todayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { fieldErrors, guestDetailsSchema } from "@/lib/validation/schemas";
import { lookup } from "@/features/operations/api";

type Filter = "All" | ReservationStatusLabel;
const FILTERS = [
  "All", "Pending", "Confirmed", "Seated", "Completed", "Cancelled", "No-show",
] as const satisfies readonly Filter[];
const ACTIONS: Partial<
  Record<ReservationStatusLabel, { label: string; to: ReservationStatusLabel }[]>
> = {
  Pending: [{ label: "Confirm", to: "Confirmed" }, { label: "Cancel", to: "Cancelled" }],
  Confirmed: [{ label: "Seat", to: "Seated" }, { label: "Cancel", to: "Cancelled" }, { label: "No-show", to: "No-show" }],
  Seated: [{ label: "Complete", to: "Completed" }],
};
const AREA_SLUGS = {
  "Dining Room": "dining-room", "Chef's Counter": "chefs-counter",
  "Hearth Bar": "hearth-bar", "Terrace": "terrace",
} as const;
/** Phone-booking form state (partySize stays text until validated). */
interface PhoneBookingForm {
  guestName: string; guestPhone: string; guestEmail: string;
  time: string; partySize: string; area: string; note: string;
}

export default function AdminReservationsPage() {
  const { toast } = useToast();
  const reservations = useAdminResource(() => fetchReservations());
  const waitlistRes = useAdminResource(fetchWaitlist);
  const [filter, setFilter] = useState<Filter>("All");
  const [confirm, setConfirm] = useState<
    { row: ReservationRow; to: ReservationStatusLabel } | null>(null);
  const [now, setNow] = useState(0);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Tick once a second only while a waitlist hold countdown is on
  // screen; otherwise the whole dashboard re-rendered every second
  // forever (batch 41). Clock starts after mount to keep render pure.
  const hasAnyHold = (waitlistRes.data?.items ?? []).some((w) => w.holdExpiresAt);
  const hasActiveHold = (waitlistRes.data?.items ?? []).some(
    (w) => (holdRemainingSeconds(w.holdExpiresAt, now) ?? 0) > 0,
  );
  useEffect(() => {
    if (!hasAnyHold) return;
    // One clock read even for an already-expired hold, so it can say
    // "hold expired" (batch 67); ticking only while a hold is live.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    if (!hasActiveHold) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hasAnyHold, hasActiveHold]);

  const rows = useMemo(() => reservations.data?.items ?? [], [reservations.data]);
  const waitlist = waitlistRes.data?.items ?? [];
  const reservationsPager = useLoadMore({
    items: rows, total: reservations.data?.meta.total ?? rows.length,
    enabled: !reservations.isSample && reservations.data !== null,
    fetchPage: async (page) => {
      const r = await fetchReservations(undefined, page);
      return { items: r.data.items, total: r.data.meta.total };
    },
    getId: (r) => r.backendId,
    onAppend: (items, total, page) => reservations.setData((list) => ({
      ...list, items, meta: { ...list.meta, total, page },
    })),
  });
  const waitlistPager = useLoadMore({
    items: waitlist, total: waitlistRes.data?.meta.total ?? waitlist.length,
    enabled: !waitlistRes.isSample && waitlistRes.data !== null,
    fetchPage: async (page) => {
      const r = await fetchWaitlist(page);
      return { items: r.data.items, total: r.data.meta.total };
    },
    getId: (w) => w.backendId,
    onAppend: (items, total, page) => waitlistRes.setData((list) => ({
      ...list, items, meta: { ...list.meta, total, page },
    })),
  });
  const counts = useMemo(() => {
    const facet = reservations.data?.statusCounts ?? {};
    const countFor = (label: ReservationStatusLabel): number =>
      facet[RESERVATION_STATUS_RAW[label]]
      ?? rows.filter((r) => r.status === label).length;
    const c: Record<Filter, number> = {
      All: reservations.data?.meta.total ?? rows.length,
      Pending: countFor("Pending"), Confirmed: countFor("Confirmed"),
      Seated: countFor("Seated"), Completed: countFor("Completed"),
      Cancelled: countFor("Cancelled"), "No-show": countFor("No-show"),
    };
    return c;
  }, [reservations.data, rows]);
  const shown = filter === "All" ? rows : rows.filter((r) => r.status === filter);

  async function apply(row: ReservationRow, to: ReservationStatusLabel): Promise<void> {
    if (busy) return;
    const fallback: ReservationRow = {
      ...row, status: to, rawStatus: RESERVATION_STATUS_RAW[to],
      depositStatus: to === "Cancelled" ? (row.depositAmount ? "Released" : "Not required")
        : to === "No-show" ? (row.depositAmount ? `Forfeited ${money(row.depositAmount)}` : "Not required")
        : to === "Confirmed" && row.depositAmount ? `Pre-authorised ${money(row.depositAmount)}` : row.depositStatus,
    };
    setBusy(row.backendId);
    try {
      const res = await setReservationStatus(row, to, fallback);
      reservations.setData((list) => ({
        ...list,
        items: list.items.map((r) => (r.backendId === row.backendId ? res.data.row : r)),
      }));
      setConfirm(null);
      const extra = res.data.depositForfeit
        ? ` Deposit forfeited ${moneyExact(res.data.depositForfeit)}.`
        : res.data.depositRefund
          ? ` Deposit refunded ${moneyExact(res.data.depositRefund)}.`
          : "";
      toast(res.data.message
        ?? `${row.code} (${row.guestName}) → ${to}. Guest texted the update.${extra}`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function waitlistAct(
    w: WaitlistRow, action: "notify" | "seat" | "remove",
  ): Promise<void> {
    if (busy) return;
    const fallback: WaitlistRow = action === "notify"
      ? { ...w, status: "Notified — 10-min hold", rawStatus: "NOTIFIED", holdExpiresAt: null }
      : { ...w, status: action === "seat" ? "Seated" : "Removed", rawStatus: action === "seat" ? "SEATED" : "REMOVED" };
    setBusy(w.backendId);
    try {
      const res = await waitlistAction(w, action, fallback);
      waitlistRes.setData((list) => ({
        ...list,
        items: (action === "notify"
          ? list.items.map((x) => (x.backendId === w.backendId ? res.data : x))
          : list.items.filter((x) => x.backendId !== w.backendId)
        ).map((x, i) => ({ ...x, position: i + 1 })),
      }));
      toast(action === "notify"
        ? `${w.name} texted: table ready, held for 10 minutes.`
        : action === "seat"
          ? `${w.name} seated from the waitlist. Queue moved up.`
          : `${w.name} removed — hold released to the next party.`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  const actionButtons = (r: ReservationRow) => (
    <div className="flex flex-wrap gap-1.5">
      {(lookup(ACTIONS, r.status) ?? []).map((a) => (
        <Button key={a.to} size="sm" disabled={busy !== null}
          variant={a.to === "Cancelled" || a.to === "No-show" ? "ghost" : "secondary"}
          onClick={() => (a.to === "Cancelled" || a.to === "No-show" || (a.to === "Confirmed" && r.depositAmount > 0))
            ? setConfirm({ row: r, to: a.to }) : void apply(r, a.to)}>
          {a.label}
        </Button>
      ))}
      {!lookup(ACTIONS, r.status) && <span className="text-sm text-ink-muted">—</span>}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Reservations" title="Tonight's book"
        line={`Deposit ${money(RESTAURANT.depositPerGuest)}/guest for parties of ${RESTAURANT.depositThreshold}+ and the Chef's Counter · free cancel to ${RESTAURANT.cancellationWindowHours}h before.`}
        action={<Button size="sm" onClick={() => setPhoneOpen(true)}><Phone className="size-4" aria-hidden /> Phone booking</Button>} />
      <SampleRow show={reservations.isSample || waitlistRes.isSample} />

      <FilterTabs label="Filter reservations by status" value={filter} onChange={setFilter}
        tabs={FILTERS.map((id) => ({ id, label: id, count: counts[id] }))} />

      {reservations.data === null && reservations.error ? (
        <AdminError message={reservations.error} onRetry={reservations.reload} />
      ) : reservations.data === null ? (
        <AdminSkeleton rows={5} />
      ) : (
        <Panel title={`${filter} reservations (${shown.length})`}>
          {shown.length === 0 ? (
            <EmptyState icon={<Phone className="size-8" aria-hidden />}
              title={filter === "All" ? "No reservations yet" : `No ${filter.toLowerCase()} reservations`}
              line={filter === "All"
                ? "New direct and phone bookings land here instantly."
                : "Nothing in this state tonight. New direct and phone bookings land here instantly."}
              action={filter !== "All"
                ? <Button size="sm" variant="secondary" onClick={() => setFilter("All")}>Show all reservations</Button>
                : undefined} />
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-md border border-line md:block">
                <table className="w-full border-collapse text-[15px]">
                  <thead><tr className="border-b border-line">
                    <th scope="col" className={thCls}>Time</th><th scope="col" className={thCls}>Guest</th><th scope="col" className={thCls}>Party</th>
                    <th scope="col" className={thCls}>Area / notes</th><th scope="col" className={thCls}>Deposit</th><th scope="col" className={thCls}>Status</th><th scope="col" className={thCls}>Actions</th>
                  </tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.backendId} className="border-b border-line/60 last:border-0">
                        <td className={tdCls}><strong>{r.time}</strong><br /><span className="text-sm text-ink-muted">{r.code} · {r.source}</span></td>
                        <td className={tdCls}><strong>{r.guestName}</strong><br /><span className="whitespace-nowrap text-sm text-ink-muted">{formatPhone(r.phone)}</span></td>
                        <td className={tdCls}>{r.partySize}</td>
                        <td className={tdCls}>{r.area}{r.occasion ? <><br /><span className="text-sm text-ink-muted">{r.occasion}</span></> : null}
                          {r.allergyNote ? <><br /><Badge tone="warning">Allergy: {r.allergyNote}</Badge></> : null}</td>
                        <td className={tdCls}>{r.depositStatus}</td>
                        <td className={tdCls}><StatusBadge status={r.status} /></td>
                        <td className={tdCls}>{actionButtons(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="space-y-3 md:hidden">
                {shown.map((r) => (
                  <li key={r.backendId} className="space-y-3 rounded-md border border-line p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="break-words font-display text-xl font-semibold">{r.time} · {r.guestName}</p>
                        <p className="break-words text-sm text-ink-muted">{r.code} · {formatPhone(r.phone)} · {r.source}</p></div>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Cell label="Party">{countLabel(r.partySize, "guest")}</Cell>
                      <Cell label="Area">{r.area}</Cell>
                      <Cell label="Deposit">{r.depositStatus}</Cell>
                      <Cell label="Notes">{[r.occasion, r.allergyNote ? `Allergy: ${r.allergyNote}` : ""].filter(Boolean).join(" · ") || "—"}</Cell>
                    </div>
                    {actionButtons(r)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <LoadMore shown={rows.length} total={reservations.data.meta.total}
            label="reservations" pager={reservationsPager} />
        </Panel>
      )}

      {waitlistRes.data === null && waitlistRes.error ? (
        <AdminError title="Waitlist queue" message={waitlistRes.error} onRetry={waitlistRes.reload} />
      ) : waitlistRes.data === null ? (
        <AdminSkeleton title="Waitlist queue" rows={3} />
      ) : (
        <Panel title={`Waitlist queue (${waitlist.length})`}>
          {waitlist.length === 0 ? (
            <p className="text-[15px] text-ink-muted">Nobody waiting right now.</p>
          ) : (
            <ul className="divide-y divide-line">
              {waitlist.map((w) => {
                const remain = now ? holdRemainingSeconds(w.holdExpiresAt, now) : null;
                return (
                  <li key={w.backendId} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <p className="font-semibold">#{w.position} {w.name} · party of {w.partySize}</p>
                      <p className="text-sm text-ink-muted">Quoted {w.quotedWait} · {w.status}
                        {remain !== null && (remain > 0
                          ? <> · hold ends in <strong className="text-ink">{formatCountdown(remain)}</strong></>
                          : <> · <strong className="text-ink">hold expired</strong></>)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {w.rawStatus === "WAITING" && (
                        <Button size="sm" disabled={busy !== null} onClick={() => void waitlistAct(w, "notify")}>Notify</Button>
                      )}
                      {w.rawStatus === "NOTIFIED" || w.rawStatus === "CLAIMED" ? (
                        <>
                          <Button size="sm" disabled={busy !== null} onClick={() => void waitlistAct(w, "seat")}>Seat now</Button>
                          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void waitlistAct(w, "remove")}>Release hold</Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <LoadMore shown={waitlist.length} total={waitlistRes.data.meta.total}
            label="waitlist entries" pager={waitlistPager} />
          <p className="mt-2 text-sm text-ink-muted">Notify texts the guest and starts a 10-minute hold countdown; after that the table goes to the next party.</p>
        </Panel>
      )}

      {confirm && (() => {
        const { row, to } = confirm;
        const late = true; // tonight's book: inside the 24h window
        const forfeit = to === "No-show" || (to === "Cancelled" && late) ? row.depositAmount : 0;
        return (
          <Modal title={`${to === "Confirmed" ? "Confirm" : to} ${row.code}?`} onClose={() => setConfirm(null)}>
            <div className="space-y-4">
              <p>{row.guestName} · {row.time} tonight · party of {row.partySize} · {row.area}.</p>
              <div className="rounded-md bg-surface/70 p-4 text-sm">
                <p className="font-semibold">Deposit maths</p>
                <ul className="mt-2 space-y-1">
                  <li>Deposit: {row.depositAmount ? `${money(RESTAURANT.depositPerGuest)} × ${countLabel(row.partySize, "guest")} = ${moneyExact(row.depositAmount)}` : "not required (party under 6, not Chef's Counter)"}</li>
                  {to === "Confirmed" && <li>Confirming pre-authorises {moneyExact(row.depositAmount)} (a hold, not a charge), released on seating.</li>}
                  {to !== "Confirmed" && <>
                    <li>Tonight&apos;s booking is inside the {RESTAURANT.cancellationWindowHours}h free-cancellation window.</li>
                    <li>Forfeited: <strong>{moneyExact(forfeit)}</strong> · Released: <strong>{moneyExact(row.depositAmount - forfeit)}</strong></li>
                  </>}
                </ul>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant={to === "Confirmed" ? "primary" : "destructive"} disabled={busy !== null}
                  onClick={() => void apply(row, to)}>
                  Yes, {to === "Confirmed" ? "confirm booking" : to === "No-show" ? "mark no-show" : "cancel booking"}
                </Button>
                <Button variant="secondary" onClick={() => setConfirm(null)}>Go back</Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {phoneOpen && <PhoneBookingModal onClose={() => setPhoneOpen(false)} onAdd={(r) => {
        reservations.setData((list) => ({
          ...list,
          items: [...list.items, r].sort((a, b) => a.time.localeCompare(b.time)),
        }));
        setPhoneOpen(false);
        toast(`Phone booking ${r.code} added for ${r.guestName}, party of ${r.partySize} at ${r.time}.`);
      }} />}
    </div>
  );
}

function PhoneBookingModal({ onClose, onAdd }: { onClose: () => void; onAdd: (r: ReservationRow) => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState<PhoneBookingForm>({
    guestName: "", guestPhone: "", guestEmail: "", time: "7:00 PM",
    partySize: "2", area: "Dining Room", note: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = (k: keyof PhoneBookingForm) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const party = Number(form.partySize) || 0;
  const deposit = party >= RESTAURANT.depositThreshold || form.area === "Chef's Counter" ? party * RESTAURANT.depositPerGuest : 0;

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    const parsed = guestDetailsSchema.safeParse(form);
    const errs: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
    if (!party || party < 1) errs.partySize = "Party size must be at least 1 guest.";
    if (party > RESTAURANT.maxOnlinePartySize) errs.partySize = `Parties over ${RESTAURANT.maxOnlinePartySize} go through Private Dining — take an enquiry instead.`;
    if (Object.keys(errs).length) { setErrors(errs); focusFirstInvalid(errs, ["guestName", "guestPhone", "guestEmail", "partySize"]); return; }
    const code = confirmationCode("EO-RES");
    const fallback: ReservationRow = {
      backendId: code, code, time: form.time, date: todayISO(),
      guestName: form.guestName.trim(), phone: form.guestPhone.trim(),
      email: form.guestEmail.trim(), partySize: party, area: form.area,
      areaSlug: lookup(AREA_SLUGS, form.area) ?? "",
      occasion: form.note.trim() || undefined,
      status: deposit ? "Pending" : "Confirmed",
      rawStatus: deposit ? "PENDING" : "CONFIRMED",
      depositStatus: deposit ? `Due ${money(deposit)}` : "Not required",
      source: "Phone", depositAmount: deposit, startsAt: "",
    };
    const m = /^(\d{1,2}):(\d{2})\s(AM|PM)$/.exec(form.time);
    const hour24 = m ? (Number(m[1]) % 12) + (m[3] === "PM" ? 12 : 0) : 19;
    const time24 = `${String(hour24).padStart(2, "0")}:${m?.[2] ?? "00"}`;
    setSaving(true);
    try {
      const res = await createAdminReservation({
        guestName: form.guestName.trim(), guestPhone: form.guestPhone.trim(),
        guestEmail: form.guestEmail.trim() || undefined,
        date: todayISO(), time24, partySize: party,
        areaSlug: lookup(AREA_SLUGS, form.area),
        occasion: form.note.trim() || undefined,
      }, fallback);
      onAdd(res.data);
    } catch (err) {
      toast(apiErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Phone booking" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <Field id="guestName" label="Guest name" required error={errors.guestName}>
          <TextInput id="guestName" autoComplete="off" value={form.guestName} error={errors.guestName} onChange={set("guestName")} placeholder="Full name" />
        </Field>
        <Field id="guestPhone" label="Phone" required error={errors.guestPhone} hint="Confirmation text goes here.">
          <TextInput id="guestPhone" type="tel" autoComplete="off" value={form.guestPhone} error={errors.guestPhone} onChange={set("guestPhone")} placeholder="+1 555 010 2211" />
        </Field>
        <Field id="guestEmail" label="Email" optional error={errors.guestEmail}>
          <TextInput id="guestEmail" type="email" autoComplete="off" value={form.guestEmail} error={errors.guestEmail} onChange={set("guestEmail")} placeholder="name@example.com" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="time" label="Time" required>
            <SelectInput id="time" value={form.time} onChange={set("time")}>
              {["5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM"].map((t) => <option key={t}>{t}</option>)}
            </SelectInput>
          </Field>
          <Field id="partySize" label="Party size" required error={errors.partySize}>
            <TextInput id="partySize" type="number" min={1} max={8} value={form.partySize} error={errors.partySize} onChange={set("partySize")} />
          </Field>
          <Field id="area" label="Area" required>
            <SelectInput id="area" value={form.area} onChange={set("area")}>
              {RESTAURANT.areas.map((a) => <option key={a}>{a}</option>)}
            </SelectInput>
          </Field>
        </div>
        <Field id="note" label="Occasion / allergy note" optional>
          <TextInput id="note" value={form.note} onChange={set("note")} placeholder="Anniversary, shellfish allergy…" />
        </Field>
        <p className="rounded-md bg-surface/70 px-4 py-3 text-sm" aria-live="polite">
          {deposit ? <>Deposit due: <strong>{money(deposit)}</strong> ({money(RESTAURANT.depositPerGuest)} × {party}) — booking stays Pending until the card hold is taken.</>
            : "No deposit required for this party."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}><Plus className="size-4" aria-hidden /> Add booking</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}
