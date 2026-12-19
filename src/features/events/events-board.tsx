"use client";
import { CalendarDays, CircleAlert, Clock, CreditCard, MapPin, Ticket, Users } from "lucide-react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { FilterChips, Stepper, SuccessCard, SummaryRow, focusFirstInvalid, submitEnquiry } from "@/features/public-content/shared";
import {
  apiErrorMessage, apiPost, isBackendConfigured, mapFieldErrors,
} from "@/lib/api/client";
import {
  confirmPaymentStatus, confirmStripePayment, fetchPaymentStatus,
  fetchPaymentsConfig, parsePaymentIntent, postCreatePaymentPath,
  resolveStripePublishableKey, stripeCardUnavailable,
  type PaymentIntentInfo, type PaymentsConfig, type StripeCardHandle,
} from "@/features/payments";
import type { StripeCardFieldState } from "@/features/payments/stripe-card-field";

// Stripe Elements loads only when a publishable key is configured.
const StripeCardField = dynamic(
  () =>
    import("@/features/payments/stripe-card-field").then(
      (m) => m.StripeCardField,
    ),
  { ssr: false },
);
import { ENDPOINTS } from "@/lib/api/endpoints";
import { confirmationCode, countLabel, formatDate, money, moneyExact, round2 } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import type { RestaurantEvent } from "@/lib/types";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";

const FILTERS = ["All", "Tasting", "Chef's Table", "Classes", "Free"] as const;
type EventFilter = (typeof FILTERS)[number];

const TIERS = [
  { id: "standard", label: "Standard seat", extra: 0, line: "Included in the ticket price." },
  { id: "pairing", label: "With pairing", extra: 35, line: "Pour matched to each course by our bar lead." },
  { id: "counter", label: "Counter seat", extra: 20, line: "Front row at the pass, watch the hearth work." },
];

const bookingSchema = (seatsLeft: number) => z.object({
  qty: z.number().int()
    .min(1, "Choose at least 1 seat.")
    .max(seatsLeft, `Only ${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} left for this event — reduce the quantity to ${seatsLeft} or fewer.`),
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  dietary: z.string().trim().max(300, "Keep dietary notes under 300 characters."),
});

const waitlistSchema = z.object({ name: nameSchema, email: emailSchema, phone: phoneSchema });

type BookingValues = z.infer<ReturnType<typeof bookingSchema>>;
type BookingFormValues = Omit<BookingValues, "qty">;
type WaitlistValues = z.infer<typeof waitlistSchema>;
type EventFormErrors = Partial<Record<keyof BookingValues | keyof WaitlistValues, string>>;
/** Backend BookEventDto — distinct from the form values above. */
interface EventBookingPayload {
  tierId?: string;
  guestName: string; guestEmail: string; guestPhone: string;
  quantity: number; dietaryNote?: string;
}
interface EventWaitlistPayload {
  guestName: string; guestEmail: string; guestPhone: string;
  quantity: 1; joinWaitlist: true;
}
interface EventBookingResponse {
  reference?: string; bookingId?: string;
  payment?: {
    paymentId?: string; clientSecret?: string | null; stub?: boolean;
  } | null;
}

function EventCard({
  event, payments, paymentsLoaded,
}: {
  event: RestaurantEvent;
  payments: PaymentsConfig | null;
  paymentsLoaded: boolean;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState<null | "book" | "waitlist">(null);
  const [tierId, setTierId] = useState(event.tiers?.[0]?.id ?? TIERS[0].id);
  const [qty, setQty] = useState(2);
  const [form, setForm] = useState<BookingFormValues>({ name: "", email: "", phone: "", dietary: "" });
  const [wait, setWait] = useState<WaitlistValues>({ name: "", email: "", phone: "" });
  const [errors, setErrors] = useState<EventFormErrors>({});
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [waitlisted, setWaitlisted] = useState(false);
  const configured = isBackendConfigured();
  const [pendingPayment, setPendingPayment] = useState<{
    payment: PaymentIntentInfo; publishableKey: string; reference: string;
  } | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState<string | null>(null);
  const [paymentLocked, setPaymentLocked] = useState(false);
  const stripeHandleRef = useRef<StripeCardHandle | null>(null);
  const [stripeField, setStripeField] = useState<StripeCardFieldState>({
    ready: false, complete: false, error: null,
  });
  const publishableKey =
    configured && paymentsLoaded
      ? resolveStripePublishableKey(payments)
      : null;
  const cardPaymentUnavailable =
    configured && paymentsLoaded && stripeCardUnavailable(payments);
  const realStripePayment = publishableKey !== null && !cardPaymentUnavailable;
  const showStripeField = realStripePayment || pendingPayment !== null;
  const stripePublishableKey =
    publishableKey ?? pendingPayment?.publishableKey ?? null;
  const formRef = useRef<HTMLFormElement>(null);
  const waitRef = useRef<HTMLFormElement>(null);

  const free = event.pricePerPerson === 0;
  // Backend tiers (when the event came from the API) replace the
  // sample tier list; prices are server-set per tier.
  const tierOptions = event.tiers
    ? event.tiers.map((t) => ({
        id: t.id, label: t.name,
        extra: Math.max(0, t.price - event.pricePerPerson), line: "",
      }))
    : TIERS;
  const tier = tierOptions.find((t) => t.id === tierId) ?? tierOptions[0];
  const perPerson = event.pricePerPerson + (free ? 0 : tier.extra);
  const subtotal = round2(perPerson * qty);
  const tax = round2(subtotal * RESTAURANT.taxRate);
  const total = round2(subtotal + tax);
  const prefix = `ev-${event.id}`;

  /**
   * Confirm the created booking's PaymentIntent with Stripe Elements,
   * then verify with the backend. Only backend PAID shows "booked";
   * a decline retries on the SAME booking hold, processing locks pay.
   */
  async function attemptStripePayment(pending: {
    payment: PaymentIntentInfo; publishableKey: string; reference: string;
  }) {
    const handle = stripeHandleRef.current;
    if (!handle || !pending.payment.clientSecret || !pending.payment.paymentId) {
      setStripeNotice(
        `Booking ${pending.reference} is held — enter your card below ` +
          `to finish paying and confirm your seats.`,
      );
      return;
    }
    setStripeError(null);
    setStripeNotice(null);
    const outcome = await confirmStripePayment({
      handle,
      clientSecret: pending.payment.clientSecret,
      paymentId: pending.payment.paymentId,
      billingDetails: {
        name: form.name, email: form.email, phone: form.phone,
      },
      confirmStatus: confirmPaymentStatus,
      fetchStatus: fetchPaymentStatus,
    });
    if (outcome.kind === "paid") {
      setPendingPayment(null);
      setCode(pending.reference);
      toast(
        `Booked — reference ${pending.reference}. Confirmation sent to ${form.email}.`,
      );
    } else if (outcome.kind === "declined" || outcome.kind === "failed") {
      setStripeError(outcome.message);
    } else {
      setPaymentLocked(true);
      setStripeNotice(
        `Booking ${pending.reference}: ${outcome.message} ` +
          `Questions? Call ${RESTAURANT.phone}.`,
      );
    }
  }

  async function onBook(e: FormEvent) {
    e.preventDefault();
    if (pendingPayment) {
      if (paymentLocked) return;
      if (!stripeField.complete) {
        setStripeError(
          stripeField.error ??
            "Enter your card details to finish paying for these seats.",
        );
        return;
      }
      setSending(true);
      try {
        await attemptStripePayment(pendingPayment);
      } finally {
        setSending(false);
      }
      return;
    }
    if (!free && configured && !paymentsLoaded) {
      toast("Still loading payment options — one moment, then try again.", "error");
      return;
    }
    if (!free && realStripePayment && !stripeField.complete) {
      setStripeError(
        stripeField.error ??
          "Enter your card details — card payment is processed securely by Stripe.",
      );
      return;
    }
    const parsed = bookingSchema(event.seatsLeft).safeParse({ qty, ...form });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      // Backend BookEventDto: tierId (backend tier only), guest*
      // fields, quantity; totals are server-priced. Paid bookings
      // return a payment intent — stub mode confirms via
      // confirm-stub, real Stripe needs Stripe.js (see contract).
      const d = parsed.data;
      const payload: EventBookingPayload = {
        tierId: event.tiers ? tierId : undefined,
        guestName: d.name, guestEmail: d.email, guestPhone: d.phone,
        quantity: d.qty, dietaryNote: d.dietary || undefined,
      };
      const { data, isSample } = await apiPost<EventBookingResponse>(
        ENDPOINTS.eventBookings(event.id), payload,
        { reference: confirmationCode("EO-EVT") },
      );
      const ref = data.reference ?? confirmationCode("EO-EVT");
      if (!isSample && !free) {
        const payment = parsePaymentIntent(data.payment);
        const paymentPath = postCreatePaymentPath(payment, publishableKey);
        if (paymentPath === "stub" && data.bookingId) {
          const stubPayload: Record<string, never> = {};
          await apiPost<{ ok: boolean }>(
            ENDPOINTS.eventBookingConfirmStub(data.bookingId), stubPayload, { ok: true },
          );
        } else if (paymentPath === "stripe" && payment && publishableKey) {
          const pending = { payment, publishableKey, reference: ref };
          setPendingPayment(pending);
          await attemptStripePayment(pending);
          return;
        } else if (paymentPath !== "none" || payment) {
          // Real intent we cannot confirm here: seats are held, not
          // booked — never claim otherwise.
          toast(
            `Booking ${ref} is held but card payment could not be ` +
              `completed in this browser — please call ${RESTAURANT.phone} ` +
              `to finish paying before the hold expires.`,
            "error",
          );
          return;
        }
      }
      setCode(ref);
      toast(`Booked — reference ${ref}. Confirmation sent to ${form.email}.`);
    } catch (error) {
      setErrors(mapFieldErrors(error, {
        guestName: "name", guestEmail: "email", guestPhone: "phone",
        quantity: "qty", dietaryNote: "dietary",
      }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  async function onWaitlist(e: FormEvent) {
    e.preventDefault();
    const parsed = waitlistSchema.safeParse(wait);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(waitRef.current);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      // No separate event-waitlist endpoint: booking with
      // joinWaitlist:true (guest phone required by the backend).
      const d = parsed.data;
      const payload: EventWaitlistPayload = {
        guestName: d.name, guestEmail: d.email, guestPhone: d.phone,
        quantity: 1, joinWaitlist: true,
      };
      await submitEnquiry(ENDPOINTS.eventBookings(event.id), payload, "EO-EVT");
      setWaitlisted(true);
      toast("You're on the waitlist — we'll email if seats open.");
    } catch (error) {
      setErrors(mapFieldErrors(error, {
        guestName: "name", guestEmail: "email", guestPhone: "phone",
      }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface/60 shadow-sm">
      <div className="relative aspect-[16/10]">
        <Image src={event.imageUrl} alt={event.imageAlt} fill sizes="(min-width: 768px) 560px, 100vw" className="object-cover" />
        <div className="absolute left-4 top-4 flex gap-2">
          <Badge tone="dark">{event.category}</Badge>
          {event.soldOut && <Badge tone="error" className="border-transparent bg-error text-on-status shadow-sm">Sold out</Badge>}
          {!event.soldOut && event.seatsLeft <= 3 && <Badge tone="warning" className="border-transparent bg-warning text-on-status shadow-sm">Only {countLabel(event.seatsLeft, "seat")} left</Badge>}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h2 className="font-display text-2xl font-semibold">{event.title}</h2>
        <ul className="mt-3 space-y-1.5 text-[15px] text-ink-muted">
          <li className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0 text-gold-text" aria-hidden />{formatDate(event.date)}</li>
          <li className="flex items-center gap-2"><Clock className="size-4 shrink-0 text-gold-text" aria-hidden />{event.time}</li>
          <li className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-gold-text" aria-hidden />{event.room}</li>
          <li className="flex items-center gap-2"><Users className="size-4 shrink-0 text-gold-text" aria-hidden />
            {event.soldOut ? `All ${countLabel(event.capacity, "seat")} taken` : `${event.seatsLeft} of ${event.capacity} seats left`}</li>
        </ul>
        <p className="mt-3 text-ink-muted">{event.includes}</p>
        <p className="mt-2 text-sm text-ink-muted">
          Dietary needs? Tell us at booking — at least <strong className="text-ink">48 hours ahead</strong> so the kitchen can plan.
        </p>
        <p className="mt-4 font-display text-3xl font-semibold text-gold-text">
          {free ? "Free" : money(event.pricePerPerson)}
          {!free && <span className="text-base font-normal text-ink-muted"> / person</span>}
        </p>

        {code ? (
          <div className="mt-5">
            <SuccessCard code={code} title="You're booked"
              line={`${qty} seat${qty === 1 ? "" : "s"} for ${event.title} on ${formatDate(event.date)} at ${event.time}. Confirmation is on its way to ${form.email}.`} />
          </div>
        ) : waitlisted ? (
          <div className="mt-5">
            <SuccessCard title="You're on the waitlist"
              line={`If seats open for ${event.title}, we'll email ${wait.email} first — you'll have 10 minutes to claim them.`} />
          </div>
        ) : event.soldOut ? (
          open === "waitlist" ? (
            <form ref={waitRef} noValidate onSubmit={onWaitlist} className="mt-5 space-y-4 border-t border-line pt-5">
              <Field id={`${prefix}-wait-name`} label="Your name" required error={errors.name}>
                <TextInput id={`${prefix}-wait-name`} autoComplete="name" value={wait.name} error={errors.name}
                  onChange={(e) => setWait((w) => ({ ...w, name: e.target.value }))} placeholder="e.g. Maya Rahman" />
              </Field>
              <Field id={`${prefix}-wait-email`} label="Email" required error={errors.email}
                hint="We email you the moment seats open.">
                <TextInput id={`${prefix}-wait-email`} type="email" autoComplete="email" value={wait.email} error={errors.email}
                  onChange={(e) => setWait((w) => ({ ...w, email: e.target.value }))} placeholder="name@example.com" />
              </Field>
              <Field id={`${prefix}-wait-phone`} label="Phone" required error={errors.phone}>
                <TextInput id={`${prefix}-wait-phone`} type="tel" autoComplete="tel" value={wait.phone} error={errors.phone}
                  onChange={(e) => setWait((w) => ({ ...w, phone: e.target.value }))} placeholder="+1 555 010 2211" />
              </Field>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" loading={sending}>Join waitlist</Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
              </div>
            </form>
          ) : (
            <Button variant="secondary" className="mt-5 w-full" onClick={() => setOpen("waitlist")}>
              Join waitlist
            </Button>
          )
        ) : open === "book" ? (
          <form ref={formRef} noValidate onSubmit={onBook} className="mt-5 space-y-5 border-t border-line pt-5">
            {!free && (
              <fieldset>
                <legend className="flex items-center gap-2 text-sm font-semibold">
                  Ticket tier <SampleBadge />
                </legend>
                <div className="mt-2 space-y-2">
                  {tierOptions.map((t) => (
                    <label key={t.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input border border-line bg-surface px-4 py-2.5 has-checked:border-gold-text">
                      <input type="radio" name={`${prefix}-tier`} value={t.id} checked={tierId === t.id}
                        onChange={() => setTierId(t.id)} className="size-5 accent-[#7a5a1e]" />
                      <span className="flex-1">
                        <span className="font-semibold">{t.label}</span>
                        <span className="block text-sm text-ink-muted">{t.line}</span>
                      </span>
                      <span className="font-semibold">{t.extra === 0 ? "Included" : `+${money(t.extra)}`}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div>
              <p className="mb-1.5 text-sm font-semibold">Seats <span aria-hidden className="text-error">*</span>
                <span className="ml-2 font-normal text-ink-muted">{event.seatsLeft} left</span></p>
              <Stepper id={`${prefix}-qty`} label="seats" value={qty} min={1} max={20}
                onChange={setQty} error={errors.qty} />
              {errors.qty && <p id={`${prefix}-qty-error`} role="alert" className="mt-1.5 text-sm font-medium text-error">{errors.qty}</p>}
            </div>
            <Field id={`${prefix}-name`} label="Guest name" required error={errors.name}>
              <TextInput id={`${prefix}-name`} autoComplete="name" value={form.name} error={errors.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Maya Rahman" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={`${prefix}-email`} label="Email" required error={errors.email}>
                <TextInput id={`${prefix}-email`} type="email" autoComplete="email" value={form.email} error={errors.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@example.com" />
              </Field>
              <Field id={`${prefix}-phone`} label="Phone" required error={errors.phone}>
                <TextInput id={`${prefix}-phone`} type="tel" autoComplete="tel" value={form.phone} error={errors.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+1 555 010 2211" />
              </Field>
            </div>
            <Field id={`${prefix}-dietary`} label="Dietary needs" optional error={errors.dietary}
              hint="At least 48 hours before the event, please.">
              <TextInput id={`${prefix}-dietary`} value={form.dietary} error={errors.dietary}
                onChange={(e) => setForm((f) => ({ ...f, dietary: e.target.value }))} placeholder="e.g. vegetarian, nut allergy" />
            </Field>
            {!free && (
              <div className="rounded-md border border-dashed border-line bg-surface/70 p-4">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <CreditCard className="size-5 text-gold-text" aria-hidden /> Payment
                  {cardPaymentUnavailable ? (
                    <Badge tone="info">Card payment unavailable</Badge>
                  ) : showStripeField ? (
                    <Badge tone="info">Secure card payment</Badge>
                  ) : (
                    <Badge tone="info">Demo checkout</Badge>
                  )}
                </p>
                {configured && !paymentsLoaded ? (
                  <p className="mt-1 text-sm text-ink-muted" aria-live="polite">
                    Loading payment options…
                  </p>
                ) : cardPaymentUnavailable ? (
                  <p role="alert" className="mt-2 flex items-start gap-2 text-sm">
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
                    <span>
                      Card payment is not available in this browser yet.
                      Please call{" "}
                      <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
                        {RESTAURANT.phone}
                      </a>{" "}
                      to book and pay by phone.
                    </span>
                  </p>
                ) : showStripeField && stripePublishableKey ? (
                  <>
                    <p className="mt-1 text-sm text-ink-muted">
                      Card payment is processed securely by Stripe — your
                      card details never touch our servers. Seats are
                      confirmed once payment is verified.
                    </p>
                    {stripeNotice && (
                      <div role="alert" className="mt-3 flex items-start gap-2.5 rounded-lg border border-error bg-error/10 px-4 py-3 text-[15px]">
                        <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                        <p>{stripeNotice}</p>
                      </div>
                    )}
                    <div className="mt-3">
                      <Field id={`${prefix}-stripe-card`} label="Card details" required>
                        <StripeCardField
                          id={`${prefix}-stripe-card`}
                          publishableKey={stripePublishableKey}
                          error={stripeError ?? undefined}
                          onHandle={(handle) => { stripeHandleRef.current = handle; }}
                          onState={(state) => {
                            setStripeField(state);
                            if (state.complete) setStripeError(null);
                          }}
                        />
                      </Field>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-ink-muted">
                      This portfolio demo never charges a card. In production, secure card payment
                      (Stripe) appears here.
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3" aria-hidden>
                      <TextInput disabled autoComplete="cc-number" inputMode="numeric" placeholder="4242 4242 4242 4242" className="sm:col-span-1" tabIndex={-1} />
                      <TextInput disabled autoComplete="cc-exp" inputMode="numeric" placeholder="MM / YY" tabIndex={-1} />
                      <TextInput disabled autoComplete="cc-csc" inputMode="numeric" placeholder="CVC" tabIndex={-1} />
                    </div>
                  </>
                )}
              </div>
            )}
            <div aria-live="polite" className="rounded-md bg-surface/70 px-4 py-3">
              <SummaryRow label={`${moneyExact(perPerson)} × ${qty} seat${qty === 1 ? "" : "s"}`} value={moneyExact(subtotal)} />
              <SummaryRow label="Booking fee" value="$0.00 — No booking fee" />
              <SummaryRow muted label={<>Tax (8.875%) <SampleBadge className="ml-1" /></>} value={moneyExact(tax)} />
              <SummaryRow strong label="Total" value={moneyExact(total)} />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" loading={sending}
                disabled={!free && (paymentLocked || cardPaymentUnavailable || (configured && !paymentsLoaded))}>
                <Ticket className="size-5" aria-hidden />{" "}
                {free
                  ? "Reserve free seats"
                  : pendingPayment
                    ? `Pay — ${moneyExact(total)}`
                    : `Book — ${moneyExact(total)}`}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}
                disabled={pendingPayment !== null}>Cancel</Button>
            </div>
          </form>
        ) : (
          <Button className="mt-5 w-full" onClick={() => setOpen("book")}>
            {free ? "Reserve free seats" : "Book seats"}
          </Button>
        )}
      </div>
    </article>
  );
}

export function EventsBoard({ events }: { events: RestaurantEvent[] }) {
  const [filter, setFilter] = useState<EventFilter>("All");
  const [payments, setPayments] = useState<PaymentsConfig | null>(null);
  const [paymentsLoaded, setPaymentsLoaded] = useState(
    !isBackendConfigured(),
  );
  useEffect(() => {
    if (!isBackendConfigured()) return;
    let live = true;
    fetchPaymentsConfig()
      .then((config) => { if (live) setPayments(config); })
      .catch(() => { /* env key / post-submit guard still applies */ })
      .finally(() => { if (live) setPaymentsLoaded(true); });
    return () => { live = false; };
  }, []);
  const options = useMemo(() => FILTERS.map((f) => ({
    id: f, label: f,
    count: f === "All" ? events.length : events.filter((e) => e.category === f).length,
  })), [events]);
  const visible = filter === "All" ? events : events.filter((e) => e.category === filter);

  return (
    <div>
      <FilterChips label="Filter events by type" options={options} value={filter} onChange={setFilter} />
      <p className="mt-4 text-sm text-ink-muted" role="status">
        Showing {visible.length} of {countLabel(events.length, "event")}{filter !== "All" ? ` — ${filter}` : ""}.
      </p>
      {visible.length === 0 ? (
        <div className="mt-8">
          <EmptyState icon={<CalendarDays className="size-10" aria-hidden />}
            title={filter === "All" ? "No events scheduled yet" : `No ${filter} events scheduled`}
            line={filter === "All"
              ? "New dates are announced to the mailing list first."
              : "Nothing in this category right now — new dates are announced to the mailing list first."}
            action={filter !== "All"
              ? <Button variant="secondary" onClick={() => setFilter("All")}>Show all events</Button>
              : undefined} />
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-5 md:grid-cols-2">
          {visible.map((e) => (
            <EventCard key={e.id} event={e} payments={payments}
              paymentsLoaded={paymentsLoaded} />
          ))}
        </div>
      )}
    </div>
  );
}
