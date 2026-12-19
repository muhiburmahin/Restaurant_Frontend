"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus, Check, CircleAlert, Clock, CreditCard, MapPin, Minus, Phone, Plus, Search, Users,
} from "lucide-react";
import { RESTAURANT } from "@/lib/constants/restaurant";
import {
  apiErrorMessage, apiPost, isBackendConfigured, mapFieldErrors,
} from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { areaSlug, centsToDollars } from "@/lib/api/mappers";
import { RESTAURANT_TIME_ZONE, confirmationCode, countLabel, formatDate, money, restaurantTodayISO } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, Card, SampleBadge } from "@/components/ui/misc";
import dynamic from "next/dynamic";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useStepFocus } from "@/lib/use-step-focus";
import {
  buildIcs, cancellationTerms, depositAmount, depositRequired, downloadIcs,
  focusFirstError, formatCardNumber, formatExpiry, generateSlots, isMonday,
  type TimeSlot,
} from "./booking";
import {
  fetchAvailability, policyDeposit,
  type Availability, type AvailabilitySlot,
} from "./availability";
import { IdempotencyKeyHolder } from "@/features/checkout/idempotency";
import {
  fetchPaymentsConfig, realCardPaymentUnavailable,
  type PaymentsConfig,
} from "@/features/payments";
import type {
  CardValues, ReservationSubmitValues, Step1Values,
} from "./schemas";

type ReservationField =
  | keyof Step1Values | "slotTime"
  | "guestName" | "guestPhone" | "guestEmail" | "policyAccept"
  | keyof CardValues;
type ReservationErrors = Partial<Record<ReservationField, string>>;

/** Backend CreateReservationDto — distinct from the form values. */
interface CreateReservationPayload {
  date: string; time: string; partySize: number;
  guestName: string; guestPhone: string; guestEmail?: string;
  areaSlug: string; occasion?: string; allergyNote?: string;
  policyAccepted: true;
}
/** Backend ModifyReservationDto. */
interface ModifyReservationPayload {
  phone: string; date: string; time: string; partySize: number;
  areaSlug: string; occasion?: string; allergyNote?: string;
}
interface CancelReservationPayload { phone: string }
interface ReservationResponse {
  code?: string; depositStatus?: string; depositRequiredCents?: number;
  paymentPending?: boolean;
  payment?: { paymentId?: string; stub?: boolean } | null;
}

// Radix dialog loads only when the cancel-confirm modal is first opened,
// keeping it out of the /reservations initial bundle.
const Modal = dynamic(() => import("@/components/ui/modal").then((m) => m.Modal), { ssr: false });

export interface ReservationPrefill {
  area?: string;
  guests?: number;
  date?: string;
  time?: string;
}

type AreaName = "Dining Room" | "Chef's Counter" | "Hearth Bar" | "Terrace";
const AREA_HINTS: Record<AreaName, string> = {
  "Dining Room": "The main room, hearth in view",
  "Chef's Counter": "Eight seats at the fire — deposit applies",
  "Hearth Bar": "Counter seats, full menu",
  Terrace: "Outside, weather permitting",
};
const OCCASIONS = ["Birthday", "Anniversary", "Date night", "Business dinner", "Celebration", "Just dinner"] as const;
type Occasion = (typeof OCCASIONS)[number];

/** Deep links may carry "7:30 PM" or "19:30" — normalise to the slot value. */
function prefillSlotValue(time?: string): string {
  if (!time) return "";
  if (/^\d{2}:\d{2}$/.test(time)) return time;
  const m = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return "";
  let hour = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") hour += 12;
  return `${String(hour).padStart(2, "0")}:${m[2]}`;
}

interface Confirmed {
  code: string;
  depositStatus: string;
  isSample: boolean;
  /** Snapshot of the booked slot/deposit (live slots may refill). */
  slotValue: string;
  slotTime: string;
  deposit: number;
}

export function ReservationWizard({ prefill }: { prefill: ReservationPrefill }) {
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const stepHeadingRef = useStepFocus<HTMLHeadingElement>([step]);
  const [errors, setErrors] = useState<ReservationErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [modifying, setModifying] = useState(false);
  const [cancelled, setCancelled] = useState<{ forfeit: number; isSample: boolean } | null>(null);
  const [showCancel, setShowCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const resultHeadingRef = useStepFocus<HTMLHeadingElement>([confirmed, cancelled, modifying]);

  const [area, setArea] = useState(
    prefill.area && RESTAURANT.areas.includes(prefill.area) ? prefill.area : "",
  );
  const [guests, setGuests] = useState(
    prefill.guests && prefill.guests >= 1 ? Math.min(prefill.guests, 12) : 2,
  );
  const [date, setDate] = useState(prefill.date ?? "");
  const [rawSlotValue, setSlotValue] = useState(() => prefillSlotValue(prefill.time));
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [occasion, setOccasion] = useState<Occasion | "">("");
  const [allergyNote, setAllergyNote] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [policyAccept, setPolicyAccept] = useState(false);

  /* Live availability (configured backend) vs labelled sample slots
     (demo). Refetches debounced on date/party/area change; before a
     date is chosen it still loads today's policy + areas so step-1
     policy copy and area options are server truth, not constants. */
  const configured = isBackendConfigured();
  const [availability, setAvailability] = useState<{
    area: string;
    data: Availability;
  } | null>(null);
  const [availLoading, setAvailLoading] = useState(false);
  const [availError, setAvailError] = useState<string | null>(null);
  const [availRetry, setAvailRetry] = useState(0);
  const availSeqRef = useRef(0);
  const [payments, setPayments] = useState<PaymentsConfig | null>(null);
  const idempotencyRef = useRef(new IdempotencyKeyHolder());

  useEffect(() => {
    if (!configured) return;
    let live = true;
    fetchPaymentsConfig()
      .then((config) => { if (live) setPayments(config); })
      .catch(() => { /* post-submit non-stub guard still applies */ });
    return () => { live = false; };
  }, [configured]);

  useEffect(() => {
    if (!configured) return;
    const seq = ++availSeqRef.current;
    const timer = setTimeout(() => {
      setAvailLoading(true);
      fetchAvailability({ date: date || restaurantTodayISO(), partySize: guests, area: area || undefined })
        .then((data) => {
          if (availSeqRef.current !== seq) return;
          setAvailability(data ? { area, data } : null);
          setAvailError(null);
        })
        .catch((error: unknown) => {
          if (availSeqRef.current !== seq) return;
          setAvailability(null);
          setAvailError(apiErrorMessage(error));
        })
        .finally(() => {
          if (availSeqRef.current === seq) setAvailLoading(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [configured, date, guests, area, availRetry]);

  const policy = availability?.data.policy;
  const depositThreshold = policy?.depositPartyThreshold ?? RESTAURANT.depositThreshold;
  const depositPerGuest = policy?.depositPerGuest ?? RESTAURANT.depositPerGuest;
  const bookingWindowDays = policy?.bookingWindowDays ?? RESTAURANT.bookingWindowDays;
  const maxOnlinePartySize = policy?.maxOnlinePartySize ?? RESTAURANT.maxOnlinePartySize;
  const cancellationWindowHours =
    policy?.freeCancelHours ?? RESTAURANT.cancellationWindowHours;
  const areaOptions =
    configured && availability?.data.areas.length
      ? availability.data.areas.map((a) => a.name)
      : RESTAURANT.areas;
  // Slots are only server truth for the exact date/party/area fetched.
  const liveAvailability =
    configured &&
    availability &&
    availability.area === area &&
    availability.data.date === date &&
    availability.data.partySize === guests
      ? availability.data
      : null;

  const sampleSlots = useMemo(
    () => (date && area && !isMonday(date) ? generateSlots(date, area) : []),
    [date, area],
  );
  const slots: Array<TimeSlot | AvailabilitySlot> = configured
    ? (liveAvailability?.slots ?? [])
    : sampleSlots;
  // A chosen/prefilled slot only counts while it is still open for the
  // current date + area; changing either simply deselects a full slot.
  const selectedSlot = slots.find((s) => s.value === rawSlotValue && s.status === "available");
  const slotValue = selectedSlot?.value ?? "";
  const selectedDeposit =
    selectedSlot && "deposit" in selectedSlot ? selectedSlot.deposit : undefined;
  const deposit = configured
    ? (selectedDeposit ??
      (liveAvailability ? policyDeposit(liveAvailability, area, guests) : 0))
    : depositAmount(area, guests);
  const needsDeposit = configured ? deposit > 0 : depositRequired(area, guests);
  // Real Stripe (paymentsStub=false) cannot be confirmed in-browser
  // until Stripe.js lands — never collect a fake card or claim paid.
  const cardPaymentUnavailable = needsDeposit && realCardPaymentUnavailable(payments);

  const clearError = (key: ReservationField) =>
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  async function goStep2() {
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ step1Schema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const values: Step1Values = { area, guests, date };
    const result = step1Schema(maxOnlinePartySize, bookingWindowDays).safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, ["area", "guests", "date"]);
      return;
    }
    setErrors({});
    setStep(2);
  }

  function goStep3() {
    if (!slotValue || !selectedSlot) {
      const errs = { slotTime: "Choose a time — full slots can join the waitlist instead." };
      setErrors(errs);
      focusFirstError(errs, ["slotTime"]);
      return;
    }
    setErrors({});
    setStep(3);
  }

  async function submit() {
    const [{ reservationSubmitSchema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const schema = reservationSubmitSchema(needsDeposit && !cardPaymentUnavailable);
    const values: ReservationSubmitValues = {
      guestName, guestPhone, guestEmail, policyAccept, cardNumber, cardExpiry, cardCvc,
    };
    const result = schema.safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, [
        "guestName", "guestPhone", "guestEmail", "cardNumber", "cardExpiry", "cardCvc", "policyAccept",
      ]);
      return;
    }
    setErrors({});
    setSubmitting(true);
    const fallbackCode = confirmed?.code ?? confirmationCode("EO-RES");
    const fallbackStatus = needsDeposit
      ? `Pre-authorised ${money(deposit)} — released when you are seated`
      : "No deposit required";
    try {
      // Backend CreateReservationDto / ModifyReservationDto: date +
      // 24h time + areaSlug; deposit is server-priced (never sent);
      // modify is its own endpoint and needs the booking phone.
      // One Idempotency-Key per booking intent: retries of this exact
      // attempt replay on the backend instead of double-booking; a
      // changed slot/party/guest mints a new key, success resets it.
      const idempotencyKey = confirmed
        ? undefined
        : idempotencyRef.current.keyFor(
            JSON.stringify([date, slotValue, guests, area, guestName.trim(), guestPhone.trim()]),
          );
      const modifyPayload: ModifyReservationPayload = {
        phone: guestPhone.trim(), date, time: slotValue,
        partySize: guests, areaSlug: areaSlug(area),
        occasion: occasion || undefined,
        allergyNote: allergyNote.trim() || undefined,
      };
      const createPayload: CreateReservationPayload = {
        date, time: slotValue, partySize: guests,
        guestName: guestName.trim(), guestPhone: guestPhone.trim(),
        guestEmail: guestEmail.trim() || undefined,
        areaSlug: areaSlug(area),
        occasion: occasion || undefined,
        allergyNote: allergyNote.trim() || undefined,
        policyAccepted: true,
      };
      const { data, isSample } = confirmed
        ? await apiPost<ReservationResponse>(
            ENDPOINTS.reservationModify(confirmed.code),
            modifyPayload,
            { code: fallbackCode, depositStatus: fallbackStatus },
          )
        : await apiPost<ReservationResponse>(
            ENDPOINTS.reservations,
            createPayload,
            { code: fallbackCode, depositStatus: fallbackStatus },
            { idempotencyKey },
          );
      // Stub payments (no Stripe configured) complete via
      // confirm-status whenever a stub intent exists. A non-stub
      // intent needs Stripe.js to confirm the clientSecret — until
      // then the deposit is NOT paid and we say so, never fake it.
      if (!isSample && data.payment?.stub && data.payment.paymentId) {
        const stubPayload: Record<string, never> = {};
        await apiPost<{ ok: boolean }>(
          ENDPOINTS.paymentConfirmStatus(data.payment.paymentId), stubPayload, { ok: true },
        );
      } else if (!isSample && data.payment && !data.payment.stub) {
        toast(
          `Your table is held (${data.code ?? fallbackCode}) but the deposit ` +
            `payment could not be completed in this browser yet — please call ` +
            `${RESTAURANT.phone} to finish paying the deposit.`,
          "error",
        );
        return;
      }
      idempotencyRef.current.reset();
      setModifying(false);
      setConfirmed({
        code: data.code ?? fallbackCode,
        depositStatus: isSample
          ? fallbackStatus
          : data.paymentPending
            ? "Deposit payment pending — we will text you to complete it"
            : data.depositRequiredCents
              ? `Deposit ${money(centsToDollars(data.depositRequiredCents))} — ${String(data.depositStatus ?? "").toLowerCase().replace(/_/g, " ")}`
              : "No deposit required",
        isSample,
        slotValue,
        slotTime: selectedSlot?.time ?? slotValue,
        deposit: isSample
          ? deposit
          : centsToDollars(data.depositRequiredCents ?? Math.round(deposit * 100)),
      });
      toast(confirmed ? "Reservation updated." : "Table booked — see you soon.");
    } catch (error) {
      setErrors(mapFieldErrors(error, { policyAccepted: "policyAccept" }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmCancel() {
    if (!confirmed) return;
    const terms = cancellationTerms(
      date, confirmed.slotValue, confirmed.deposit, cancellationWindowHours,
    );
    setCancelling(true);
    try {
      // Backend cancel needs code + booking phone (guest proof).
      const payload: CancelReservationPayload = { phone: guestPhone.trim() };
      const { data, isSample } = await apiPost<{ depositForfeitCents?: number }>(
        ENDPOINTS.reservationCancel(confirmed.code),
        payload,
        { depositForfeitCents: Math.round(terms.forfeitAmount * 100) },
      );
      setShowCancel(false);
      setCancelled({
        forfeit: isSample ? terms.forfeitAmount : centsToDollars(data.depositForfeitCents),
        isSample,
      });
      toast("Reservation cancelled.");
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setCancelling(false);
    }
  }

  function resetAll() {
    idempotencyRef.current.reset();
    setConfirmed(null);
    setModifying(false);
    setCancelled(null);
    setStep(1);
    setSlotValue("");
    setPolicyAccept(false);
    setCardNumber("");
    setCardExpiry("");
    setCardCvc("");
    setErrors({});
  }

  const summaryLine = [
    area || "Area to choose",
    `${guests} guest${guests === 1 ? "" : "s"}`,
    date ? formatDate(date) : "Date to choose",
    selectedSlot ? selectedSlot.time : null,
  ].filter(Boolean).join(" · ");

  /* ------------------------------ cancelled ------------------------------ */
  if (cancelled && confirmed) {
    return (
      <Card className="mx-auto max-w-2xl text-center">
        <p className="eyebrow">Reservation {confirmed.code}</p>
        <h2 ref={resultHeadingRef} tabIndex={-1} className="mt-2 font-display text-3xl font-semibold outline-none">Cancelled</h2>
        <p className="mx-auto mt-3 max-w-md text-ink-muted">
          {cancelled.forfeit > 0
            ? `This was inside the ${RESTAURANT.cancellationWindowHours}-hour window, so the ${money(cancelled.forfeit)} deposit is forfeited, as shown before you confirmed.`
            : confirmed.deposit > 0
              ? `Cancelled in good time — your ${money(confirmed.deposit)} deposit pre-authorisation is released in full.`
              : "Your table has been released. No charge was made."}
        </p>
        {cancelled.isSample && <SampleBadge className="mt-4" />}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button onClick={resetAll}>Book another table</Button>
          <ButtonLink href="/menu" variant="secondary">Browse the menu</ButtonLink>
        </div>
      </Card>
    );
  }

  /* ----------------------------- confirmation ----------------------------- */
  if (confirmed && !modifying) {
    const terms = cancellationTerms(
      date, confirmed.slotValue, confirmed.deposit, cancellationWindowHours,
    );
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">You are booked</p>
              <h2 ref={resultHeadingRef} tabIndex={-1} className="mt-1 font-display text-3xl font-semibold outline-none">{confirmed.code}</h2>
            </div>
            <div className="flex items-center gap-2">
              {confirmed.isSample && <SampleBadge />}
              <Badge tone="success"><Check className="size-3.5" aria-hidden /> Confirmed</Badge>
            </div>
          </div>
          <dl className="mt-6 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
            <div><dt className="font-semibold">When</dt><dd className="text-ink-muted">{formatDate(date)} at {confirmed.slotTime}</dd></div>
            <div><dt className="font-semibold">Where</dt><dd className="text-ink-muted">{area}, {RESTAURANT.name}, {RESTAURANT.address}</dd></div>
            <div><dt className="font-semibold">Party</dt><dd className="text-ink-muted">{guests} guest{guests === 1 ? "" : "s"} under {guestName.trim()}</dd></div>
            <div><dt className="font-semibold">Deposit</dt><dd className="text-ink-muted">{confirmed.depositStatus}</dd></div>
            {occasion && <div><dt className="font-semibold">Occasion</dt><dd className="text-ink-muted">{occasion}</dd></div>}
            {allergyNote.trim() && <div><dt className="font-semibold">Allergy note</dt><dd className="text-ink-muted">{allergyNote.trim()}</dd></div>}
          </dl>
          <p className="mt-5 rounded-md bg-surface px-4 py-3 text-sm">
            Running late? Call us on{" "}
            <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
              {RESTAURANT.phone}
            </a>{" "}
            and we will hold your table for 15 minutes. Free cancellation until{" "}
            {terms.deadline.toLocaleString("en-US", { timeZone: RESTAURANT_TIME_ZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })}.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              onClick={() =>
                downloadIcs(
                  `${confirmed.code}.ics`,
                  buildIcs({ code: confirmed.code, dateISO: date, slotValue: confirmed.slotValue, area, guests, guestName: guestName.trim() }),
                )
              }
            >
              <CalendarPlus className="size-5" aria-hidden /> Add to calendar
            </Button>
            <ButtonLink href="/contact" variant="secondary">
              <MapPin className="size-5" aria-hidden /> Directions
            </ButtonLink>
            <Button
              variant="secondary"
              onClick={() => { setModifying(true); setStep(1); setErrors({}); }}
            >
              Modify reservation
            </Button>
            <ButtonLink
              href={`/track?type=reservation&code=${encodeURIComponent(confirmed.code)}`}
              variant="secondary">
              <Search className="size-5" aria-hidden /> Check this reservation later
            </ButtonLink>
            <Button variant="ghost" onClick={() => setShowCancel(true)}>
              Cancel reservation
            </Button>
          </div>
          <p className="mt-4 text-sm text-ink-muted">
            Guest booking — no account needed. We text your confirmation to {guestPhone.trim()}.
          </p>
        </Card>

        {showCancel && (
          <Modal title={`Cancel ${confirmed.code}?`} onClose={() => setShowCancel(false)}>
            <div className="space-y-3 text-[15px]">
              <p>
                {formatDate(date)} at {confirmed.slotTime} · {area} · {guests} guest{guests === 1 ? "" : "s"}
              </p>
              {confirmed.deposit === 0 ? (
                <p className="rounded-md bg-surface px-4 py-3">
                  No deposit was taken for this booking, so cancelling costs nothing.
                </p>
              ) : terms.freeCancellation ? (
                <p className="rounded-md bg-surface px-4 py-3">
                  You are cancelling more than {countLabel(cancellationWindowHours, "hour")} ahead
                  ({countLabel(Math.floor(terms.hoursUntil), "hour")} to go), so your {money(confirmed.deposit)} deposit
                  pre-authorisation is <strong>released in full — {money(0)} charged</strong>.
                </p>
              ) : (
                <p className="rounded-md bg-error/10 px-4 py-3">
                  This is inside the {cancellationWindowHours}-hour window
                  ({countLabel(Math.max(0, Math.floor(terms.hoursUntil)), "hour")} to go), so the{" "}
                  <strong>{money(terms.forfeitAmount)} deposit will be forfeited</strong> if you cancel now.
                </p>
              )}
              <div className="flex flex-wrap gap-3 pt-2">
                <Button variant="destructive" loading={cancelling} onClick={confirmCancel}>
                  Yes, cancel my table
                </Button>
                <Button variant="secondary" onClick={() => setShowCancel(false)}>
                  Keep my reservation
                </Button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  /* -------------------------------- wizard -------------------------------- */
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <p className="shrink-0 whitespace-nowrap font-semibold" aria-live="polite">Step {step} of 3</p>
          <p className="text-right text-sm text-ink-muted">{summaryLine}</p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface" role="progressbar"
          aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={`Step ${step} of 3`}>
          <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${(step / 3) * 100}%` }} />
        </div>
        <ol className="mt-2 flex justify-between text-sm text-ink-muted">
          {["Area, guests & date", "Time", "Your details"].map((labelText, i) => (
            <li key={labelText} aria-current={step === i + 1 ? "step" : undefined} className={cn(step === i + 1 && "font-semibold text-ink")}>{labelText}</li>
          ))}
        </ol>
      </div>

      {step === 1 && (
        <div className="space-y-8">
          <h2 ref={stepHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">
            Area, guests &amp; date
          </h2>
          <section aria-labelledby="policy-heading" className="rounded-lg border border-line bg-surface/60 p-6">
            <h2 id="policy-heading" className="font-display text-xl font-semibold">Before you book</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px]">
              <li>
                Parties of {depositThreshold} or more and the Chef&apos;s Counter need a{" "}
                {money(depositPerGuest)}-per-guest deposit, pre-authorised (not charged) at booking.
              </li>
              <li>Cancel free up to {countLabel(cancellationWindowHours, "hour")} before your slot; a no-show forfeits the deposit.</li>
              <li>Bookings open {countLabel(bookingWindowDays, "day")} ahead. We are closed Mondays.</li>
              <li>Smart casual dress. Children are welcome — tell us about high chairs in the allergy note.</li>
              <li>Online booking seats up to {maxOnlinePartySize}; larger parties go through Private Dining.</li>
            </ul>
          </section>

          <fieldset>
            <legend className="text-sm font-semibold">
              Where would you like to sit? <span aria-hidden className="text-error">*</span>
            </legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2" id="area" tabIndex={-1} role="group"
              aria-label="Where would you like to sit?"
              aria-describedby={errors.area ? "area-error" : undefined}>
              {areaOptions.map((a) => (
                <label
                  key={a}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border-[1.5px] bg-surface/50 px-4 py-3 transition-colors",
                    area === a ? "border-gold-text ring-2 ring-primary/60" : "border-line hover:border-gold-text",
                  )}
                >
                  <input
                    type="radio" name="area" value={a} checked={area === a}
                    onChange={() => { setArea(a); clearError("area"); }}
                    className="mt-1 size-5 shrink-0 accent-[#7a5a1e]"
                  />
                  <span>
                    <span className="block font-semibold">{a}</span>
                    <span className="block text-sm text-ink-muted">
                      {Object.entries(AREA_HINTS).find(([name]) => name === a)?.[1] ?? ""}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {errors.area && (
              <p id="area-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.area}
              </p>
            )}
          </fieldset>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p id="guests-label" className="text-sm font-semibold">
                Guests <span aria-hidden className="text-error">*</span>
              </p>
              <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby="guests-label"
                aria-describedby={errors.guests ? "guests-error" : undefined}>
                <BoundButton
                  id="guests" aria-label="Remove one guest"
                  atBound={guests <= 1}
                  onClick={() => { setGuests((g) => Math.max(1, g - 1)); clearError("guests"); }}
                  className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-secondary aria-disabled:opacity-40"
                >
                  <Minus className="size-5" aria-hidden />
                </BoundButton>
                <span aria-live="polite" className="min-w-16 text-center text-lg font-semibold">
                  {guests} guest{guests === 1 ? "" : "s"}
                </span>
                <BoundButton
                  aria-label="Add one guest"
                  atBound={guests >= 12}
                  onClick={() => { setGuests((g) => Math.min(12, g + 1)); clearError("guests"); }}
                  className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-secondary aria-disabled:opacity-40"
                >
                  <Plus className="size-5" aria-hidden />
                </BoundButton>
              </div>
              {guests > maxOnlinePartySize && (
                <p className="mt-2 rounded-md bg-warning/10 px-3 py-2 text-sm">
                  For {countLabel(guests, "guest")} we seat you properly through{" "}
                  <Link href="/private-dining" className="font-semibold text-gold-text underline-offset-4 hover:underline">
                    Private Dining
                  </Link>{" "}
                  — online booking goes up to {maxOnlinePartySize}.
                </p>
              )}
              {errors.guests && (
                <p id="guests-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.guests}
                </p>
              )}
            </div>

            <Field id="date" label="Date" required error={errors.date}
              hint={`Closed Mondays · book up to ${countLabel(bookingWindowDays, "day")} ahead`}>
              <TextInput
                id="date" type="date" value={date} error={errors.date}
                min={restaurantTodayISO()} max={restaurantTodayISO(bookingWindowDays)}
                onChange={(e) => {
                  const v = e.target.value;
                  setDate(v);
                  setErrors((err) => ({
                    ...err,
                    date: v && isMonday(v) ? "We are closed Mondays — pick Tuesday to Sunday." : "",
                  }));
                }}
              />
            </Field>
          </div>

          {needsDeposit && area && (
            <p className="rounded-md bg-surface px-4 py-3 text-[15px]">
              A {money(deposit)} deposit ({money(depositPerGuest)} × {countLabel(guests, "guest")}) will be
              pre-authorised in the final step — not charged unless you no-show or cancel late.
            </p>
          )}

          {configured && availError && (
            <p role="alert" className="flex flex-wrap items-center gap-2 rounded-md bg-error/10 px-4 py-3 text-[15px]">
              <CircleAlert className="size-4 shrink-0 text-error" aria-hidden />
              {availError}
              <button type="button" onClick={() => setAvailRetry((n) => n + 1)}
                className="font-semibold text-gold-text underline-offset-4 hover:underline">
                Retry
              </button>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={goStep2}>Choose a time</Button>
            <p className="text-sm text-ink-muted">Guest booking — no account needed.</p>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div>
            <h2 ref={stepHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">
              Times for {formatDate(date)} · {area}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-ink-muted">
              Dinner service, kitchen until {RESTAURANT.kitchenCloseTime}.{" "}
              {!configured && <SampleBadge />}
              {configured && availLoading && (
                <span aria-live="polite">Checking live availability…</span>
              )}
            </p>
            {configured && availError && (
              <p role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-error/10 px-4 py-3 text-[15px]">
                <CircleAlert className="size-4 shrink-0 text-error" aria-hidden />
                {availError}
                <button type="button" onClick={() => setAvailRetry((n) => n + 1)}
                  className="font-semibold text-gold-text underline-offset-4 hover:underline">
                  Retry
                </button>
              </p>
            )}
            {configured && !availLoading && !availError && liveAvailability?.closed && (
              <p role="alert" className="mt-3 rounded-md bg-surface px-4 py-3 text-[15px]">
                {liveAvailability.closedReason ??
                  "We are closed that day — please pick another date."}
              </p>
            )}
            {configured && !availLoading && !availError &&
              liveAvailability && !liveAvailability.closed &&
              !liveAvailability.anyAvailable && (
              <p role="alert" className="mt-3 rounded-md bg-surface px-4 py-3 text-[15px]">
                No table fits {guests} guest{guests === 1 ? "" : "s"} in {area} that
                evening — join the waitlist below or try another date or area.
              </p>
            )}
          </div>
          <div id="slotTime" tabIndex={-1} role="group" aria-label="Available times"
            aria-describedby={errors.slotTime ? "slotTime-error" : undefined}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {slots.map((slot) => {
              const selected = slotValue === slot.value;
              if (slot.status === "available") {
                return (
                  <button
                    key={slot.value} type="button" aria-pressed={selected}
                    onClick={() => { setSlotValue(slot.value); clearError("slotTime"); }}
                    className={cn(
                      "min-h-11 rounded-md border-[1.5px] px-3 py-2.5 text-left transition-colors",
                      selected
                        ? "border-gold-text bg-primary font-semibold text-on-primary"
                        : "border-line bg-surface/50 hover:border-gold-text",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      {slot.time}
                      {selected && <Check className="size-4" aria-hidden />}
                    </span>
                    {slot.seatsLeft <= 4 && (
                      <span className={cn("block text-[13px]", selected ? "text-on-primary" : "text-warning")}>
                        Only {countLabel(slot.seatsLeft, "seat")} left
                      </span>
                    )}
                    {"deposit" in slot && slot.deposit !== null && slot.deposit > 0 && (
                      <span className={cn("block text-[13px]", selected ? "text-on-primary" : "text-ink-muted")}>
                        {money(slot.deposit)} deposit
                      </span>
                    )}
                  </button>
                );
              }
              return (
                <div key={slot.value} className="min-h-11 rounded-md border border-line bg-surface/30 px-3 py-2.5 text-ink-muted">
                  <span className="flex items-center justify-between gap-2">
                    <span className="line-through">{slot.time}</span>
                    <span className="text-[13px] font-semibold">{slot.status === "past" ? "Passed" : "Full"}</span>
                  </span>
                  {"reason" in slot && slot.reason && (
                    <span className="block text-[13px]">{slot.reason}</span>
                  )}
                  {slot.status === "full" && (
                    <Link
                      href={`/waitlist?area=${encodeURIComponent(area)}&guests=${guests}&date=${date}&time=${encodeURIComponent(slot.time)}`}
                      className="mt-0.5 inline-block py-1 text-[13px] font-semibold text-gold-text underline-offset-4 hover:underline"
                    >
                      Full — join waitlist
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
          {errors.slotTime && (
            <p id="slotTime-error" role="alert" className="flex items-start gap-1.5 text-sm font-medium text-error">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.slotTime}
            </p>
          )}
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Clock className="size-4 shrink-0" aria-hidden />
            Nothing suits? Walk-ins are quoted about {countLabel(RESTAURANT.walkInWaitMinutes, "minute")} tonight —{" "}
            <Link href={`/waitlist?area=${encodeURIComponent(area)}&guests=${guests}`}
              className="font-semibold text-gold-text underline-offset-4 hover:underline">
              join the waitlist
            </Link>.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
            <Button size="lg" onClick={goStep3}>Continue to your details</Button>
          </div>
        </div>
      )}

      {step === 3 && selectedSlot && (
        <form
          className="space-y-6"
          noValidate
          onSubmit={(e) => { e.preventDefault(); void submit(); }}
        >
          <div>
            <h2 ref={stepHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">Your details</h2>
            <p className="mt-1 text-ink-muted">{summaryLine}</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="guestName" label="Full name" required error={errors.guestName}>
              <TextInput id="guestName" autoComplete="name" value={guestName} error={errors.guestName}
                placeholder="e.g. Maya Rahman"
                onChange={(e) => { setGuestName(e.target.value); clearError("guestName"); }} />
            </Field>
            <Field id="guestPhone" label="Phone (for your confirmation text)" required error={errors.guestPhone}>
              <TextInput id="guestPhone" type="tel" autoComplete="tel" value={guestPhone} error={errors.guestPhone}
                placeholder="+1 555 010 2211"
                onChange={(e) => { setGuestPhone(e.target.value); clearError("guestPhone"); }} />
            </Field>
            <Field id="guestEmail" label="Email" optional error={errors.guestEmail}
              hint="For a copy of your confirmation">
              <TextInput id="guestEmail" type="email" autoComplete="email" value={guestEmail} error={errors.guestEmail}
                placeholder="name@example.com"
                onChange={(e) => { setGuestEmail(e.target.value); clearError("guestEmail"); }} />
            </Field>
            <Field id="occasion" label="Occasion" optional>
              <SelectInput id="occasion" value={occasion}
                onChange={(e) => setOccasion(
                  OCCASIONS.find((o) => o === e.target.value) ?? "",
                )}>
                <option value="">No occasion</option>
                {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
              </SelectInput>
            </Field>
          </div>
          <Field id="allergyNote" label="Allergies or requests" optional
            hint="Allergies, high chairs, quiet corner — we read every note">
            <TextArea id="allergyNote" value={allergyNote} maxLength={300}
              placeholder="e.g. Shellfish allergy for one guest"
              onChange={(e) => setAllergyNote(e.target.value)} />
          </Field>

          {needsDeposit && (
            <section aria-labelledby="deposit-heading" className="rounded-lg border border-line bg-surface/60 p-6">
              <h3 id="deposit-heading" className="flex flex-wrap items-center gap-2 font-display text-xl font-semibold">
                <CreditCard className="size-5" aria-hidden /> Deposit pre-authorisation
                {!cardPaymentUnavailable && (
                  <Badge tone="info">Demo — no real card is charged</Badge>
                )}
              </h3>
              <p className="mt-2 text-[15px]">
                <strong>{money(deposit)}</strong> ({money(depositPerGuest)} × {countLabel(guests, "guest")}
                {area === "Chef's Counter" ? ", Chef's Counter" : ""}) is pre-authorised now and released
                when you are seated. Cancel free up to {countLabel(cancellationWindowHours, "hour")} before;
                a no-show or late cancellation forfeits it.
              </p>
              {cardPaymentUnavailable ? (
                <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-md bg-error/10 px-4 py-3 text-[15px]">
                  <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                  <span>
                    Card payment for deposits is not available in this browser yet,
                    so this booking cannot be completed online. Please call{" "}
                    <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
                      {RESTAURANT.phone}
                    </a>{" "}
                    and we will book your table and take the deposit by phone.
                  </span>
                </p>
              ) : (
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                <Field id="cardNumber" label="Card number" required error={errors.cardNumber}>
                  <TextInput id="cardNumber" inputMode="numeric" autoComplete="cc-number"
                    value={cardNumber} error={errors.cardNumber} placeholder="4242 4242 4242 4242"
                    onChange={(e) => { setCardNumber(formatCardNumber(e.target.value)); clearError("cardNumber"); }} />
                </Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field id="cardExpiry" label="Expiry (MM/YY)" required error={errors.cardExpiry}>
                    <TextInput id="cardExpiry" inputMode="numeric" autoComplete="cc-exp"
                      value={cardExpiry} error={errors.cardExpiry} placeholder="08/28"
                      onChange={(e) => { setCardExpiry(formatExpiry(e.target.value)); clearError("cardExpiry"); }} />
                  </Field>
                  <Field id="cardCvc" label="Security code" required error={errors.cardCvc}>
                    <TextInput id="cardCvc" inputMode="numeric" autoComplete="cc-csc"
                      value={cardCvc} error={errors.cardCvc} placeholder="123" maxLength={4}
                      onChange={(e) => { setCardCvc(e.target.value.replace(/\D/g, "")); clearError("cardCvc"); }} />
                  </Field>
                </div>
              </div>
              )}
            </section>
          )}

          <div>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-line bg-surface/50 px-4 py-3">
              <input
                id="policyAccept" type="checkbox" checked={policyAccept}
                onChange={(e) => { setPolicyAccept(e.target.checked); clearError("policyAccept"); }}
                className="mt-0.5 size-5 shrink-0 accent-[#7a5a1e]"
                aria-invalid={!!errors.policyAccept}
                aria-describedby={errors.policyAccept ? "policyAccept-error" : undefined}
              />
              <span className="text-[15px]">
                I accept the booking policy:{" "}
                {needsDeposit
                  ? `${money(deposit)} deposit pre-authorised, free cancellation up to ${countLabel(cancellationWindowHours, "hour")} before, no-show forfeits the deposit.`
                  : `free cancellation up to ${countLabel(cancellationWindowHours, "hour")} before my slot.`}{" "}
                <span aria-hidden className="text-error">*</span>
              </span>
            </label>
            {errors.policyAccept && (
              <p id="policyAccept-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.policyAccept}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => setStep(2)}>Back</Button>
            <Button type="submit" size="lg" loading={submitting} disabled={cardPaymentUnavailable}>
              <Users className="size-5" aria-hidden />
              {confirmed ? "Save changes" : "Book my table"}
            </Button>
            <a href={RESTAURANT.phoneHref}
              className="inline-flex min-h-11 items-center gap-2 font-semibold text-gold-text underline-offset-4 hover:underline">
              <Phone className="size-4" aria-hidden /> Prefer to call? {RESTAURANT.phone}
            </a>
          </div>
        </form>
      )}
    </div>
  );
}
