"use client";
import { Check, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { SampleBadge } from "@/components/ui/misc";
import { StatusBadge } from "@/features/admin/shared";
import {
  lookupReservation, lookupWaitlist, trackOrder,
  type LookedUpReservationView, type LookedUpWaitlistView,
  type TrackedOrderView,
} from "@/features/account/account-api";
import { apiErrorMessage, isBackendConfigured, mapFieldErrors } from "@/lib/api/client";
import { formatDate, formatInstantDateTimeLabel, formatInstantTimeLabel, formatMinuteRange, holdRemainingSeconds, moneyExact } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { cn } from "@/lib/utils";

/**
 * Guest lookup — order / reservation / waitlist tabs on /track.
 * Backend (phone always in the POST body, never the URL):
 *   POST /public/orders/{code}/track {phone}
 *   POST /public/reservations/{code}/lookup {phone}
 *   POST /public/waitlist/{code}/lookup {phone} (code = entry id)
 * Demo mode resolves only the labelled samples; configured mode
 * shows the real record or the backend's exact error. No account.
 */

type LookupTab = "order" | "reservation" | "waitlist";

const TABS: { id: LookupTab; label: string }[] = [
  { id: "order", label: "Order" },
  { id: "reservation", label: "Reservation" },
  { id: "waitlist", label: "Waitlist" },
];

const COPY: Record<LookupTab, {
  heading: string; intro: string; demoHint: string;
  codeLabel: string; codePlaceholder: string; codeHint?: string;
  phoneHint: string; submit: string; miss: string; errorTail: string;
}> = {
  order: {
    heading: "Find your order",
    intro: "Enter the order code from your confirmation and the phone number you ordered with. No account needed.",
    demoHint: " Demo sample: EO-ORD-4102 with (555) 010-2211.",
    codeLabel: "Order code", codePlaceholder: "EO-ORD-1001-X7K2",
    phoneHint: "The number you ordered with.",
    submit: "Track order",
    miss: "No sample order matches that code and phone in this demo. Try code EO-ORD-4102 with phone (555) 010-2211.",
    errorTail: "Check the code and the phone number you ordered with",
  },
  reservation: {
    heading: "Find your reservation",
    intro: "Enter the reservation code from your confirmation and the phone number you booked with. No account needed.",
    demoHint: " Demo sample: EO-RES-7318 with (555) 010-2211.",
    codeLabel: "Reservation code", codePlaceholder: "EO-RES-1001-X7K2",
    phoneHint: "The number you booked with.",
    submit: "Find reservation",
    miss: "No sample reservation matches that code and phone in this demo. Try code EO-RES-7318 with phone (555) 010-2211.",
    errorTail: "Check the code and the phone number you booked with",
  },
  waitlist: {
    heading: "Check your place in line",
    intro: "Enter the waitlist entry code from when you joined and the phone number you joined with. No account needed.",
    demoHint: " Demo sample: EO-WAIT-1001 with (555) 010-2211.",
    codeLabel: "Waitlist entry code", codePlaceholder: "Entry code from when you joined",
    codeHint: "Shown on screen when you joined the list.",
    phoneHint: "The number you joined with.",
    submit: "Check my place",
    miss: "No sample waitlist entry matches that code and phone in this demo. Try code EO-WAIT-1001 with phone (555) 010-2211.",
    errorTail: "Check the code and the phone number you joined with",
  },
};

type OrderStep =
  | "NEW" | "ACCEPTED" | "PREPARING" | "READY" | "COLLECTED"
  | "OUT_FOR_DELIVERY" | "DELIVERED";
const PICKUP_STEPS: readonly OrderStep[] = ["NEW", "ACCEPTED", "PREPARING", "READY", "COLLECTED"];
const DELIVERY_STEPS: readonly OrderStep[] = ["NEW", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const STEP_LABELS: Record<OrderStep, string> = {
  NEW: "Order received", ACCEPTED: "Accepted", PREPARING: "Preparing",
  READY: "Ready for pickup", COLLECTED: "Picked up",
  OUT_FOR_DELIVERY: "On its way", DELIVERED: "Delivered",
};

function dateTimeLabel(iso: string): string {
  return formatInstantDateTimeLabel(iso, { weekday: true }) ?? "—";
}

export function GuestLookupForm() {
  const configured = isBackendConfigured();
  // Confirmation screens link here as /track?type=reservation&code=…
  // (order links keep the original /track?code=… shape) — the code
  // alone reveals nothing; the phone still has to match.
  const searchParams = useSearchParams();
  const initialTab: LookupTab =
    searchParams.get("type") === "reservation" ? "reservation"
    : searchParams.get("type") === "waitlist" ? "waitlist"
    : "order";
  const [tab, setTab] = useState<LookupTab>(initialTab);
  const [code, setCode] = useState(() => {
    const raw = searchParams.get("code") ?? "";
    return initialTab === "waitlist" ? raw : raw.toUpperCase();
  });
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"code" | "phone", string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<TrackedOrderView | null>(null);
  const [reservation, setReservation] = useState<LookedUpReservationView | null>(null);
  const [waitlist, setWaitlist] = useState<LookedUpWaitlistView | null>(null);
  const [isSample, setIsSample] = useState(false);
  // Clock read once per lookup (batch 67), never during render:
  // an expired hold must not read "holding your table until <past>".
  const [lookedUpAt, setLookedUpAt] = useState(0);
  const reservationHold = reservation?.holdExpiresAt && lookedUpAt
    ? holdRemainingSeconds(reservation.holdExpiresAt, lookedUpAt) : null;
  const waitlistHold = waitlist?.holdExpiresAt && lookedUpAt
    ? holdRemainingSeconds(waitlist.holdExpiresAt, lookedUpAt) : null;

  const copy = COPY[tab];

  function switchTab(next: LookupTab) {
    if (next === tab) return;
    setTab(next);
    setCode("");
    setErrors({});
    setFormError(null);
    setOrder(null);
    setReservation(null);
    setWaitlist(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const [schemas, { fieldErrors }] = await Promise.all([
      import("@/features/account/schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const schema = tab === "order" ? schemas.trackOrderSchema
      : tab === "reservation" ? schemas.reservationLookupSchema
      : schemas.waitlistLookupSchema;
    const parsed = schema.safeParse({ code, phone });
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      setFormError(null);
      const first = ["code", "phone"].find((f) => errs[f]);
      if (first) document.getElementById(`track-${first}`)?.focus();
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      // Discriminated by tab so each lookup keeps its own result type.
      const result =
        tab === "order"
          ? { tab, res: await trackOrder(parsed.data.code, parsed.data.phone) }
          : tab === "reservation"
            ? { tab, res: await lookupReservation(parsed.data.code, parsed.data.phone) }
            : { tab, res: await lookupWaitlist(parsed.data.code, parsed.data.phone) };
      setIsSample(result.res.isSample);
      setLookedUpAt(Date.now());
      setOrder(null);
      setReservation(null);
      setWaitlist(null);
      if (!result.res.data) {
        setFormError(copy.miss);
        return;
      }
      if (result.tab === "order") setOrder(result.res.data);
      else if (result.tab === "reservation") setReservation(result.res.data);
      else setWaitlist(result.res.data);
    } catch (error) {
      setOrder(null);
      setReservation(null);
      setWaitlist(null);
      const errs = mapFieldErrors(error);
      if (errs.phone) {
        setErrors(errs);
        document.getElementById("track-phone")?.focus();
      } else {
        setFormError(
          `${apiErrorMessage(error)} ${copy.errorTail}, or call ${RESTAURANT.phone}.`,
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const steps = order?.type === "Delivery" ? DELIVERY_STEPS : PICKUP_STEPS;
  const stepIndex = order ? steps.findIndex((s) => s === order.statusRaw) : -1;
  const cancelled = order?.statusRaw === "CANCELLED";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div role="group" aria-label="What are you looking up?"
        className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id}
            onClick={() => switchTab(t.id)}
            className={cn(
              "min-h-11 rounded-full border px-5 font-semibold",
              tab === t.id
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-background text-ink hover:border-gold-text",
            )}>
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} noValidate
        className="rounded-lg border border-line bg-background p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">{copy.heading}</h2>
          {!configured && <SampleBadge />}
        </div>
        <p className="mt-2 text-ink-muted">
          {copy.intro}
          {!configured && copy.demoHint}
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field id="track-code" label={copy.codeLabel} required
            error={errors.code} hint={copy.codeHint}>
            <TextInput id="track-code" autoComplete="off"
              placeholder={copy.codePlaceholder}
              value={code} error={errors.code}
              onChange={(e) => setCode(
                tab === "waitlist" ? e.target.value : e.target.value.toUpperCase(),
              )} />
          </Field>
          <Field id="track-phone" label="Phone number" required error={errors.phone}
            hint={copy.phoneHint}>
            <TextInput id="track-phone" type="tel" autoComplete="tel" enterKeyHint="go"
              placeholder="+1 555 010 2211" value={phone} error={errors.phone}
              onChange={(e) => setPhone(e.target.value)} />
          </Field>
        </div>
        {formError && (
          <p role="alert" className="mt-4 rounded-md bg-error/5 px-4 py-3 text-sm font-medium text-error">
            {formError}
          </p>
        )}
        <Button type="submit" className="mt-5" loading={busy}>
          <Search className="size-4" aria-hidden /> {copy.submit}
        </Button>
      </form>

      {order && (
        <div className="rounded-lg border border-line bg-background p-6 shadow-sm sm:p-8"
          aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">{order.type} order</p>
              <h2 className="mt-1 font-display text-3xl font-semibold">{order.code}</h2>
            </div>
            <div className="flex items-center gap-2">
              {isSample && <SampleBadge />}
              <StatusBadge status={order.status} />
            </div>
          </div>
          {cancelled ? (
            <p className="mt-4 text-ink-muted">
              This order was cancelled. Any card payment is refunded to the
              original card — call {RESTAURANT.phone} if you need anything else.
            </p>
          ) : stepIndex >= 0 ? (
            <ol className="mt-8 grid grid-cols-5 gap-1" aria-label="Order progress">
              {steps.map((step, i) => (
                <li key={step} className="flex flex-col items-center gap-2 text-center">
                  <span
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full border-2 text-sm font-bold",
                      i < stepIndex
                        ? "border-success bg-success text-on-status"
                        : i === stepIndex
                          ? "border-gold-text bg-surface text-gold-text"
                          : "border-line text-ink-muted",
                    )}
                    aria-current={i === stepIndex ? "step" : undefined}
                  >
                    {i < stepIndex ? <Check className="size-4" aria-hidden /> : i + 1}
                  </span>
                  <span className={cn("text-[12.5px] leading-tight",
                    i <= stepIndex ? "font-semibold" : "text-ink-muted")}>
                    {STEP_LABELS[step]}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          <div className="mt-8 space-y-2 border-t border-line pt-5">
            {order.items.map((item, i) => (
              <div key={i} className="flex items-baseline justify-between gap-4 text-[15px]">
                <span>{item.qty} × {item.name}</span>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3 text-lg font-bold">
              <span>Total</span>
              <span className="tabular-nums">{moneyExact(order.total)}</span>
            </div>
            <p className="pt-1 text-sm text-ink-muted">
              Payment: {order.paymentStatus}
              {order.pickupCode && order.type === "Pickup"
                ? ` · Pickup code ${order.pickupCode}` : ""}
              {formatInstantTimeLabel(order.promisedAt)
                ? ` · Promised by ${formatInstantTimeLabel(order.promisedAt)}`
                : ""}
            </p>
            <p className="text-sm text-ink-muted">
              Something wrong? Call us at{" "}
              <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline underline-offset-4">
                {RESTAURANT.phone}
              </a>{" "}
              with your order code.
            </p>
          </div>
        </div>
      )}

      {reservation && (
        <div className="rounded-lg border border-line bg-background p-6 shadow-sm sm:p-8"
          aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Reservation</p>
              <h2 className="mt-1 font-display text-3xl font-semibold">{reservation.code}</h2>
            </div>
            <div className="flex items-center gap-2">
              {isSample && <SampleBadge />}
              <StatusBadge status={reservation.status} />
            </div>
          </div>
          <dl className="mt-6 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
            <div><dt className="font-semibold">When</dt>
              <dd className="text-ink-muted">{formatDate(reservation.date)} at {reservation.timeLabel}</dd></div>
            <div><dt className="font-semibold">Party</dt>
              <dd className="text-ink-muted">{reservation.partySize} guest{reservation.partySize === 1 ? "" : "s"} under {reservation.guestName}</dd></div>
            {reservation.area && (
              <div><dt className="font-semibold">Where</dt>
                <dd className="text-ink-muted">{reservation.area}, {RESTAURANT.name}, {RESTAURANT.address}</dd></div>
            )}
            <div><dt className="font-semibold">Deposit</dt>
              <dd className="text-ink-muted">
                {reservation.depositRequiredCents > 0
                  ? `${moneyExact(reservation.depositRequiredCents / 100)} · ${reservation.depositStatus}`
                  : reservation.depositStatus}
              </dd></div>
            {reservation.occasion && (
              <div><dt className="font-semibold">Occasion</dt>
                <dd className="text-ink-muted">{reservation.occasion}</dd></div>
            )}
          </dl>
          {reservation.statusRaw === "PENDING" && reservation.holdExpiresAt &&
            reservationHold !== null && (
            <p className="mt-5 rounded-md bg-surface px-4 py-3 text-sm">
              {reservationHold > 0
                ? <>Your table is held while the deposit is paid — the hold runs
                    until {dateTimeLabel(reservation.holdExpiresAt)}.</>
                : <>The deposit hold on your table has run out — it ended
                    {" "}{dateTimeLabel(reservation.holdExpiresAt)}.</>}{" "}
              Call {RESTAURANT.phone} if you need help finishing payment.
            </p>
          )}
          {(reservation.statusRaw === "CONFIRMED" || reservation.statusRaw === "PENDING") &&
            reservation.cancellation && (
            <p className="mt-5 rounded-md bg-surface px-4 py-3 text-sm">
              {reservation.cancellation.freeCancellationNow
                ? `Free cancellation until ${dateTimeLabel(reservation.cancellation.freeCancellationUntil)}.`
                : `The free-cancellation window ended ${dateTimeLabel(reservation.cancellation.freeCancellationUntil)}.`}
              {reservation.cancellation.depositForfeitCents > 0 &&
                ` Cancelling now forfeits ${moneyExact(reservation.cancellation.depositForfeitCents / 100)} of the deposit.`}
              {" "}Running late? Call{" "}
              <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
                {RESTAURANT.phone}
              </a>{" "}
              and we will hold your table for 15 minutes.
            </p>
          )}
          {reservation.statusRaw === "CANCELLED" && (
            <p className="mt-4 text-ink-muted">
              This reservation was cancelled. Book again any time, or call{" "}
              {RESTAURANT.phone} and we will help.
            </p>
          )}
          {reservation.statusRaw === "NO_SHOW" && (
            <p className="mt-4 text-ink-muted">
              This reservation is marked as a no-show. If that is wrong,
              call {RESTAURANT.phone} with your reservation code.
            </p>
          )}
          {reservation.statusRaw === "COMPLETED" && (
            <p className="mt-4 text-ink-muted">
              Thanks for dining with us — we hope to see you again soon.
            </p>
          )}
          {reservation.statusRaw === "SEATED" && (
            <p className="mt-4 text-ink-muted">You are seated — enjoy your meal.</p>
          )}
        </div>
      )}

      {waitlist && (
        <div className="rounded-lg border border-line bg-background p-6 shadow-sm sm:p-8"
          aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Waitlist · {waitlist.guestName}</p>
              <h2 className="mt-1 font-display text-3xl font-semibold">
                {waitlist.statusRaw === "WAITING" && waitlist.position !== null
                  ? `You are number ${waitlist.position} in line`
                  : waitlist.statusRaw === "NOTIFIED" || waitlist.statusRaw === "CLAIMED"
                    ? "Your table is ready"
                    : waitlist.statusRaw === "SEATED"
                      ? "Checked in — enjoy your meal"
                      : `Waitlist ${waitlist.status.toLowerCase()}`}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {isSample && <SampleBadge />}
              <StatusBadge status={waitlist.status} />
            </div>
          </div>
          <dl className="mt-6 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
            <div><dt className="font-semibold">Party</dt>
              <dd className="text-ink-muted">{waitlist.partySize} guest{waitlist.partySize === 1 ? "" : "s"}</dd></div>
            <div><dt className="font-semibold">Area</dt>
              <dd className="text-ink-muted">{waitlist.area ?? "First available"}</dd></div>
            {waitlist.estimatedWaitMinutes && (
              <div><dt className="font-semibold">Estimated wait</dt>
                <dd className="text-ink-muted">
                  About {formatMinuteRange(waitlist.estimatedWaitMinutes.min, waitlist.estimatedWaitMinutes.max) ?? "—"}
                </dd></div>
            )}
            {waitlist.preferredWindow && (
              <div><dt className="font-semibold">Preferred window</dt>
                <dd className="text-ink-muted">{waitlist.preferredWindow}</dd></div>
            )}
            {waitlist.occasion && (
              <div><dt className="font-semibold">Occasion</dt>
                <dd className="text-ink-muted">{waitlist.occasion}</dd></div>
            )}
            {waitlist.tableLabel && (
              <div><dt className="font-semibold">Table</dt>
                <dd className="text-ink-muted">{waitlist.tableLabel}</dd></div>
            )}
          </dl>
          {waitlist.statusRaw === "WAITING" && (
            <p className="mt-5 rounded-md bg-surface px-4 py-3 text-sm">
              We will text you when your table is ready and hold it for
              10 minutes. Check back here any time for your live place in line.
            </p>
          )}
          {(waitlist.statusRaw === "NOTIFIED" || waitlist.statusRaw === "CLAIMED") &&
            waitlist.holdExpiresAt && waitlistHold !== null && (
            <p className="mt-5 rounded-md bg-surface px-4 py-3 text-sm">
              {waitlistHold > 0
                ? <>We are holding your table until {dateTimeLabel(waitlist.holdExpiresAt)} —
                    please check in at the host stand.</>
                : <>The hold on your table ran out at {dateTimeLabel(waitlist.holdExpiresAt)} —
                    please see the host stand and we will help.</>}
            </p>
          )}
          {(waitlist.statusRaw === "LEFT" || waitlist.statusRaw === "REMOVED") && (
            <p className="mt-4 text-ink-muted">
              You are off the list. Join again any time, or book ahead and
              the table is yours from the start.
            </p>
          )}
          {waitlist.statusRaw === "EXPIRED" && (
            <p className="mt-4 text-ink-muted">
              The table hold ran out, so the table went to the next party.
              Rejoin the list or book ahead for another night.
            </p>
          )}
          <p className="mt-4 text-sm text-ink-muted">
            Something wrong? Call us at{" "}
            <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline underline-offset-4">
              {RESTAURANT.phone}
            </a>.
          </p>
        </div>
      )}
    </div>
  );
}

/** Back-compat name (page + earlier imports). */
export const TrackOrderForm = GuestLookupForm;
