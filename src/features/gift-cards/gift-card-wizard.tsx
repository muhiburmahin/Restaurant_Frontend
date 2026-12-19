"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Check, CircleAlert, CreditCard, Gift, Mail, Minus, Plus, Printer } from "lucide-react";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { apiErrorMessage, apiPost, isBackendConfigured, mapFieldErrors } from "@/lib/api/client";
import {
  confirmPaymentStatus, confirmStripePayment, fetchPaymentStatus,
  fetchPaymentsConfig,
  parsePaymentIntent, postCreatePaymentPath, resolveStripePublishableKey,
  stripeCardUnavailable,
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
import {
  SAMPLE_GIFT_DESIGNS, fetchGiftDesigns, giftDesignIdForSubmit,
  type GiftDesign,
} from "@/features/gift-cards/gift-designs";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { dollarsToCents } from "@/lib/api/mappers";
import { confirmationCode, money, moneyExact, todayInTimeZone, zonedWallTimeToDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, Card, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useStepFocus } from "@/lib/use-step-focus";
import { focusFirstError, formatCardNumber, formatExpiry } from "@/features/reservations/booking";
import type {
  AmountValues, GiftDelivery, GiftSubmitValues, RecipientValues,
} from "./schemas";

type GiftField =
  | keyof AmountValues | keyof RecipientValues | keyof GiftSubmitValues;
type GiftErrors = Partial<Record<GiftField, string>>;
/** Backend CreateGiftCardOrderDto — distinct from the form values. */
interface CreateGiftCardOrderPayload {
  amountCents: number;
  recipientName?: string;
  recipientEmail?: string;
  senderName: string;
  message?: string;
  occasion?: string;
  deliveryMethod: "EMAIL_NOW" | "EMAIL_SCHEDULED" | "PRINT_AT_HOME";
  scheduledAt?: string;
  buyerEmail: string;
  quantity: number;
  designId?: string;
}
interface GiftOrderResponse {
  orderId?: string;
  payment?: {
    paymentId?: string; clientSecret?: string | null; stub?: boolean;
  } | null;
}
interface GiftConfirmStubResponse {
  issued?: { giftCardCodes?: string[] } | null;
}

const AMOUNTS = [25, 50, 75, 100, 150, 250] as const;
type AmountPreset = (typeof AMOUNTS)[number];
// Demo designs; configured mode replaces these with the backend
// catalog designs (real ids) — see gift-designs.ts.
const DESIGNS: GiftDesign[] = SAMPLE_GIFT_DESIGNS;
const OCCASIONS = ["Birthday", "Anniversary", "Thank you", "Congratulations", "Holiday", "Just because"] as const;
type Occasion = (typeof OCCASIONS)[number];

function CardPreview({ design, amount, recipientName, senderName, message }: {
  design: GiftDesign;
  amount: number | null;
  recipientName: string;
  senderName: string;
  message: string;
}) {
  return (
    <figure>
      <div className="on-dark relative aspect-[8/5] w-full overflow-hidden rounded-lg shadow-md">
        <Image src={design.imageUrl} alt={design.alt} fill sizes="(max-width: 1024px) 100vw, 480px"
          className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-secondary/90 via-secondary/40 to-secondary/50" aria-hidden />
        <div className="absolute inset-0 flex flex-col justify-between p-5 text-on-dark">
          <div className="flex items-start justify-between gap-3">
            <p className="font-display text-xl font-semibold">{RESTAURANT.name}</p>
            <p className="eyebrow">Gift card</p>
          </div>
          <div>
            <p className="font-display text-4xl font-semibold">
              {amount !== null && amount > 0 ? money(amount) : "$—"}
            </p>
            <p className="mt-1 text-sm text-on-dark/85">
              For {recipientName.trim() || "someone you like"}
              {senderName.trim() ? ` · from ${senderName.trim()}` : ""}
            </p>
            {message.trim() && (
              <p className="mt-1 line-clamp-2 text-sm italic text-on-dark/85">“{message.trim()}”</p>
            )}
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-sm text-ink-muted">
        Live preview — {design.label} design. Never expires; partial redemption welcome.
      </figcaption>
    </figure>
  );
}

export function GiftCardWizard() {
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const stepHeadingRef = useStepFocus<HTMLHeadingElement>([step]);
  const [errors, setErrors] = useState<GiftErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{
    codes: string[]; isSample: boolean; paidReal?: boolean;
  } | null>(null);
  const configured = isBackendConfigured();
  const [payments, setPayments] = useState<PaymentsConfig | null>(null);
  const [paymentsLoaded, setPaymentsLoaded] = useState(!configured);
  const [pendingPayment, setPendingPayment] = useState<{
    payment: PaymentIntentInfo; publishableKey: string; orderId: string;
  } | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState<string | null>(null);
  const [paymentLocked, setPaymentLocked] = useState(false);
  const stripeHandleRef = useRef<StripeCardHandle | null>(null);
  const [stripeField, setStripeField] = useState<StripeCardFieldState>({
    ready: false, complete: false, error: null,
  });
  useEffect(() => {
    if (!configured) return;
    let live = true;
    fetchPaymentsConfig()
      .then((config) => { if (live) setPayments(config); })
      .catch(() => { /* env key / post-submit guard still applies */ })
      .finally(() => { if (live) setPaymentsLoaded(true); });
    return () => { live = false; };
  }, [configured]);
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
  const resultHeadingRef = useStepFocus<HTMLHeadingElement>([success]);

  const [chipAmount, setChipAmount] = useState<AmountPreset | null>(50);
  const [customAmount, setCustomAmount] = useState("");
  const [designId, setDesignId] = useState(DESIGNS[0].id);
  const [designs, setDesigns] = useState<GiftDesign[]>(DESIGNS);
  const [backendDesignIds, setBackendDesignIds] = useState<string[]>([]);
  const [designNote, setDesignNote] = useState<string | null>(null);

  // Configured mode: designs come from GET /public/gift-cards/catalog
  // so the chosen designId is a real backend id. On failure (or an
  // empty catalog) the preview designs stay, a note says the choice
  // is preview-only, and designId is omitted on purchase.
  useEffect(() => {
    if (!isBackendConfigured()) return;
    let live = true;
    fetchGiftDesigns()
      .then((result) => {
        if (!live || !result.fromBackend) return;
        if (result.designs.length) {
          setDesigns(result.designs);
          setBackendDesignIds(result.designs.map((d) => d.id));
          setDesignId((current) =>
            result.designs.some((d) => d.id === current)
              ? current
              : result.designs[0].id);
        } else {
          setDesignNote(
            "No gift card designs are available from the restaurant right now — the previews below are illustrative and no design will be attached to your card.",
          );
        }
      })
      .catch((error: unknown) => {
        if (!live) return;
        setDesignNote(
          `Card designs could not be loaded (${apiErrorMessage(error)}) — the previews below are illustrative and no design will be attached to your card.`,
        );
      });
    return () => { live = false; };
  }, []);
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientEmailConfirm, setRecipientEmailConfirm] = useState("");
  const [senderName, setSenderName] = useState("");
  const [message, setMessage] = useState("");
  const [occasion, setOccasion] = useState<Occasion | "">("");
  const [delivery, setDelivery] = useState<GiftDelivery>("email-now");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryTime, setDeliveryTime] = useState("09:00");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");

  const design = designs.find((d) => d.id === designId) ?? designs[0] ?? DESIGNS[0];
  const amount = useMemo(() => {
    if (customAmount.trim() !== "") {
      const n = Number(customAmount);
      return Number.isFinite(n) ? n : null;
    }
    return chipAmount;
  }, [customAmount, chipAmount]);
  const total = (amount ?? 0) * quantity;

  const clearError = (key: GiftField) =>
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  async function goStep2() {
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ amountSchema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const values: { amount: AmountValues["amount"] | undefined; designId: string } =
      { amount: amount ?? undefined, designId };
    const result = amountSchema.safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, ["amount", "designId"]);
      return;
    }
    setErrors({});
    setStep(2);
  }

  async function goStep3() {
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ recipientSchema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const schema = recipientSchema(delivery);
    const values: RecipientValues = {
      recipientName, recipientEmail, recipientEmailConfirm, senderName, message, deliveryDate, deliveryTime,
    };
    const result = schema.safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, [
        "recipientName", "recipientEmail", "recipientEmailConfirm", "senderName", "message", "deliveryDate", "deliveryTime",
      ]);
      return;
    }
    setErrors({});
    setStep(3);
  }

  /**
   * Confirm the created gift-card order's PaymentIntent with Stripe
   * Elements, then verify with the backend. Only backend PAID shows
   * success (codes are issued/emailed server-side); a decline keeps
   * the Element for a retry on the SAME order, processing locks pay.
   */
  async function attemptStripePayment(pending: {
    payment: PaymentIntentInfo; publishableKey: string; orderId: string;
  }) {
    const handle = stripeHandleRef.current;
    if (!handle || !pending.payment.clientSecret || !pending.payment.paymentId) {
      setStripeNotice(
        "Your gift card order is created — enter your card below to " +
          "finish paying. Cards are issued once payment is confirmed.",
      );
      return;
    }
    setStripeError(null);
    setStripeNotice(null);
    const outcome = await confirmStripePayment({
      handle,
      clientSecret: pending.payment.clientSecret,
      paymentId: pending.payment.paymentId,
      billingDetails: { name: senderName.trim(), email: buyerEmail.trim() },
      confirmStatus: confirmPaymentStatus,
      fetchStatus: fetchPaymentStatus,
    });
    if (outcome.kind === "paid") {
      setPendingPayment(null);
      setSuccess({ codes: [pending.orderId], isSample: false, paidReal: true });
      toast("Payment confirmed — gift card on its way.");
    } else if (outcome.kind === "declined" || outcome.kind === "failed") {
      setStripeError(outcome.message);
    } else {
      setPaymentLocked(true);
      setStripeNotice(
        `${outcome.message} Questions? Call ${RESTAURANT.phone}.`,
      );
    }
  }

  async function submit() {
    if (pendingPayment) {
      if (paymentLocked) return;
      if (!stripeField.complete) {
        setStripeError(
          stripeField.error ??
            "Enter your card details to finish paying for this gift card.",
        );
        return;
      }
      setSubmitting(true);
      try {
        await attemptStripePayment(pendingPayment);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (configured && !paymentsLoaded) {
      toast("Still loading payment options — one moment, then try again.", "error");
      return;
    }
    if (realStripePayment && !stripeField.complete) {
      setStripeError(
        stripeField.error ??
          "Enter your card details — card payment is processed securely by Stripe.",
      );
      return;
    }
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ giftSubmitSchema, giftSubmitNoCardSchema }, { fieldErrors }] =
      await Promise.all([
        import("./schemas"),
        import("@/lib/validation/schemas"),
      ]);
    const values: GiftSubmitValues = {
      buyerEmail, quantity, cardNumber, cardExpiry, cardCvc,
    };
    const result = (showStripeField || cardPaymentUnavailable
      ? giftSubmitNoCardSchema
      : giftSubmitSchema
    ).safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, ["buyerEmail", "quantity", "cardNumber", "cardExpiry", "cardCvc"]);
      return;
    }
    setErrors({});
    setSubmitting(true);
    const fallbackCodes = Array.from({ length: quantity }, () => confirmationCode("EO-GIFT"));
    try {
      // Backend CreateGiftCardOrderDto: amountCents, delivery enum,
      // scheduledAt with timezone offset. designId is sent only when
      // it is a real backend catalog id (never a sample id).
      // Cards are issued only after payment settles.
      const payload: CreateGiftCardOrderPayload = {
          amountCents: dollarsToCents(amount ?? 0),
          recipientName: recipientName.trim() || undefined,
          recipientEmail: delivery === "print" ? undefined : recipientEmail.trim(),
          senderName: senderName.trim(), message: message.trim() || undefined,
          occasion: occasion || undefined,
          deliveryMethod:
            delivery === "schedule" ? "EMAIL_SCHEDULED"
            : delivery === "print" ? "PRINT_AT_HOME"
            : "EMAIL_NOW",
          scheduledAt: delivery === "schedule"
            ? zonedWallTimeToDate(deliveryDate, deliveryTime).toISOString()
            : undefined,
          buyerEmail: buyerEmail.trim(), quantity,
          designId: giftDesignIdForSubmit(designId, backendDesignIds),
      };
      const { data, isSample } = await apiPost<GiftOrderResponse>(
        ENDPOINTS.giftCardOrders,
        payload,
        { orderId: fallbackCodes[0] },
      );
      let codes = fallbackCodes;
      if (!isSample) {
        codes = [data.orderId ?? fallbackCodes[0]];
        const payment = parsePaymentIntent(data.payment);
        const paymentPath = postCreatePaymentPath(payment, publishableKey);
        if (paymentPath === "stub" && payment?.paymentId) {
          // Stub payment: confirm, then surface issued codes.
          // Backend shape: issued: { giftCardCodes: string[] }.
          const stubPayload: Record<string, never> = {};
          const confirmed = await apiPost<GiftConfirmStubResponse>(
            ENDPOINTS.giftCardConfirmStub(payment.paymentId), stubPayload, {},
          );
          const issuedCodes = confirmed.data.issued?.giftCardCodes ?? [];
          if (issuedCodes.length) codes = issuedCodes;
        } else if (paymentPath === "stripe" && payment && publishableKey) {
          const pending = {
            payment,
            publishableKey,
            orderId: data.orderId ?? payment.paymentId ?? fallbackCodes[0],
          };
          setPendingPayment(pending);
          await attemptStripePayment(pending);
          return;
        } else {
          // Real intent we cannot confirm here (or none returned):
          // never claim the card is paid/issued.
          toast(
            `Your gift card order was created but card payment could ` +
              `not be completed in this browser — please call ` +
              `${RESTAURANT.phone} to finish paying. No card has been issued yet.`,
            "error",
          );
          return;
        }
      }
      setSuccess({ codes, isSample });
      toast("Gift card ready.");
    } catch (error) {
      setErrors(mapFieldErrors(error, { amountCents: "amount" }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  }

  function resetAll() {
    setSuccess(null);
    setPendingPayment(null);
    setStripeError(null);
    setStripeNotice(null);
    setPaymentLocked(false);
    setStep(1);
    setCustomAmount("");
    setChipAmount(50);
    setRecipientName("");
    setRecipientEmail("");
    setRecipientEmailConfirm("");
    setMessage("");
    setQuantity(1);
    setCardNumber("");
    setCardExpiry("");
    setCardCvc("");
    setErrors({});
  }

  const deliveryLabel =
    delivery === "email-now" ? "Emailed now"
    : delivery === "schedule" ? `Scheduled for ${deliveryDate} at ${deliveryTime}`
    : "Print at home";

  /* ------------------------------- success ------------------------------- */
  if (success) {
    return (
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Gift card{quantity > 1 ? "s" : ""} ready</p>
              <h2 ref={resultHeadingRef} tabIndex={-1} className="mt-1 font-display text-3xl font-semibold outline-none">{success.codes[0]}</h2>
            </div>
            <div className="flex items-center gap-2">
              {success.isSample && <SampleBadge />}
              <Badge tone="success"><Check className="size-3.5" aria-hidden /> {success.paidReal ? "Paid" : "Paid (demo)"}</Badge>
            </div>
          </div>
          {success.codes.length > 1 && (
            <ul className="mt-3 space-y-1 text-[15px]">
              {success.codes.slice(1).map((c) => <li key={c} className="font-semibold">{c}</li>)}
            </ul>
          )}
          <dl className="mt-5 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
            <div><dt className="font-semibold">Value</dt><dd className="text-ink-muted">{money(amount ?? 0)} × {quantity} = {moneyExact(total)}</dd></div>
            <div><dt className="font-semibold">Delivery</dt><dd className="text-ink-muted">{deliveryLabel}</dd></div>
            <div><dt className="font-semibold">For</dt><dd className="text-ink-muted">{recipientName.trim()}{delivery !== "print" ? ` (${recipientEmail.trim()})` : ""}</dd></div>
            <div><dt className="font-semibold">Receipt</dt><dd className="text-ink-muted">{buyerEmail.trim()}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-ink-muted">
            Never expires. Partial redemption is fine — the remaining balance stays on the card,
            and the balance check below always shows what is left.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {delivery === "print" && (
              <Button onClick={() => window.print()}>
                <Printer className="size-5" aria-hidden /> Print gift card
              </Button>
            )}
            <Button variant="secondary" onClick={resetAll}>Buy another card</Button>
          </div>
        </Card>
        <div>
          <p className="eyebrow mb-3">{delivery === "print" ? "Your printable card" : "Email preview"}</p>
          <div className="rounded-lg border border-line bg-background p-5 shadow-sm">
            {delivery !== "print" && (
              <div className="mb-4 space-y-1 border-b border-line pb-4 text-sm">
                <p><span className="font-semibold">To:</span> {recipientEmail.trim()}</p>
                <p><span className="font-semibold">Subject:</span> {senderName.trim()} sent you {money(amount ?? 0)} at {RESTAURANT.name}</p>
              </div>
            )}
            <CardPreview design={design} amount={amount} recipientName={recipientName}
              senderName={senderName} message={message} />
            <p className="mt-4 text-[15px]">
              {success.paidReal ? (
                <>
                  Payment confirmed. The gift card code is sent by email
                  once issued — keep the order reference above handy.
                  Questions? Call {RESTAURANT.phone}.
                </>
              ) : (
                <>
                  Redeem with code <strong>{success.codes[0]}</strong> at the table or at checkout.
                  Questions? Call {RESTAURANT.phone}.
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------------------- wizard -------------------------------- */
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1.25fr_1fr]">
      <div>
        <div className="mb-6">
          <div className="flex items-center justify-between gap-4">
            <p className="font-semibold" aria-live="polite">Step {step} of 3</p>
            <p className="text-sm text-ink-muted">
              {amount !== null && amount > 0 ? `${money(amount)} card · ${design.label}` : "Choose an amount"}
            </p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface" role="progressbar"
            aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={`Step ${step} of 3`}>
            <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${(step / 3) * 100}%` }} />
          </div>
          <ol className="mt-2 flex justify-between text-sm text-ink-muted">
            {["Amount & design", "Recipient & delivery", "Payment"].map((labelText, i) => (
              <li key={labelText} aria-current={step === i + 1 ? "step" : undefined} className={cn(step === i + 1 && "font-semibold text-ink")}>{labelText}</li>
            ))}
          </ol>
        </div>

        {step === 1 && (
          <div className="space-y-8">
            <h2 ref={stepHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">Amount &amp; design</h2>
            <fieldset>
              <legend className="text-sm font-semibold">
                Amount <span aria-hidden className="text-error">*</span>
              </legend>
              <div className="mt-2 flex flex-wrap gap-2.5" id="amount" tabIndex={-1} role="group"
                aria-label="Amount"
                aria-describedby={errors.amount ? "customAmount-error" : undefined}>
                {AMOUNTS.map((a) => {
                  const selected = customAmount.trim() === "" && chipAmount === a;
                  return (
                    <button key={a} type="button" aria-pressed={selected}
                      onClick={() => { setChipAmount(a); setCustomAmount(""); clearError("amount"); }}
                      className={cn(
                        "min-h-11 min-w-20 rounded-full border-[1.5px] px-5 py-2.5 font-semibold transition-colors",
                        selected
                          ? "border-gold-text bg-primary text-on-primary"
                          : "border-line bg-surface/50 hover:border-gold-text",
                      )}>
                      {money(a)}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 max-w-xs">
                <Field id="customAmount" label="Custom amount" optional error={errors.amount}
                  hint="Between $10 and $1,000">
                  <TextInput id="customAmount" inputMode="decimal" value={customAmount}
                    error={errors.amount} placeholder="e.g. 60"
                    onChange={(e) => { setCustomAmount(e.target.value.replace(/[^0-9.]/g, "")); clearError("amount"); }} />
                </Field>
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold">
                Design <span aria-hidden className="text-error">*</span>
              </legend>
              <div className="mt-2 grid grid-cols-3 gap-3" id="designId" tabIndex={-1} role="group"
                aria-label="Design"
                aria-describedby={errors.designId ? "designId-error" : undefined}>
                {designs.map((d) => {
                  const selected = designId === d.id;
                  return (
                    <button key={d.id} type="button" aria-pressed={selected}
                      aria-label={`${d.label} design${selected ? " (selected)" : ""}`}
                      onClick={() => { setDesignId(d.id); clearError("designId"); }}
                      className={cn(
                        "relative overflow-hidden rounded-md text-left transition-shadow",
                        selected ? "ring-[3px] ring-primary" : "ring-1 ring-line hover:ring-gold-text",
                      )}>
                      <span className="relative block aspect-[8/5]">
                        <Image src={d.imageUrl} alt="" fill sizes="200px" className="object-cover" />
                      </span>
                      {selected && (
                        <span className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-on-primary">
                          <Check className="size-4" aria-hidden />
                        </span>
                      )}
                      <span className="block bg-surface/70 px-3 py-2 text-sm font-semibold">{d.label}</span>
                    </button>
                  );
                })}
              </div>
              {designNote && (
                <p role="status" className="mt-2 text-sm text-ink-muted">{designNote}</p>
              )}
              {errors.designId && (
                <p id="designId-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.designId}
                </p>
              )}
            </fieldset>

            <Button size="lg" onClick={() => void goStep2()}>
              <Gift className="size-5" aria-hidden /> Continue
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <h2 ref={stepHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">Recipient &amp; delivery</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="recipientName" label="Recipient name" required error={errors.recipientName}>
                <TextInput id="recipientName" autoComplete="off" value={recipientName} error={errors.recipientName}
                  placeholder="e.g. Priya Shah"
                  onChange={(e) => { setRecipientName(e.target.value); clearError("recipientName"); }} />
              </Field>
              <Field id="senderName" label="Your name (shown as sender)" required error={errors.senderName}>
                <TextInput id="senderName" autoComplete="name" value={senderName} error={errors.senderName}
                  placeholder="e.g. Maya Rahman"
                  onChange={(e) => { setSenderName(e.target.value); clearError("senderName"); }} />
              </Field>
            </div>

            <fieldset>
              <legend className="text-sm font-semibold">Delivery</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {([
                  { value: "email-now", label: "Email now", hint: "Arrives in minutes" },
                  { value: "schedule", label: "Schedule", hint: "Pick the moment" },
                  { value: "print", label: "Print at home", hint: "Hand it over yourself" },
                ] as { value: GiftDelivery; label: string; hint: string }[]).map((opt) => (
                  <label key={opt.value}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md border-[1.5px] bg-surface/50 px-3.5 py-3",
                      delivery === opt.value ? "border-gold-text ring-2 ring-primary/60" : "border-line hover:border-gold-text",
                    )}>
                    <input type="radio" name="delivery" value={opt.value} checked={delivery === opt.value}
                      onChange={() => { setDelivery(opt.value); clearError("recipientEmail"); clearError("recipientEmailConfirm"); }}
                      className="mt-1 size-5 shrink-0 accent-[#7a5a1e]" />
                    <span>
                      <span className="block font-semibold">{opt.label}</span>
                      <span className="block text-[13px] text-ink-muted">{opt.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {delivery !== "print" && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="recipientEmail" label="Recipient email" required error={errors.recipientEmail}>
                  <TextInput id="recipientEmail" type="email" autoComplete="off" value={recipientEmail} error={errors.recipientEmail}
                    placeholder="priya@example.com"
                    onChange={(e) => { setRecipientEmail(e.target.value); clearError("recipientEmail"); }} />
                </Field>
                <Field id="recipientEmailConfirm" label="Confirm recipient email" required
                  error={errors.recipientEmailConfirm} hint="So the card lands in the right inbox">
                  <TextInput id="recipientEmailConfirm" type="email" autoComplete="off" value={recipientEmailConfirm}
                    error={errors.recipientEmailConfirm} placeholder="priya@example.com"
                    onChange={(e) => { setRecipientEmailConfirm(e.target.value); clearError("recipientEmailConfirm"); }} />
                </Field>
              </div>
            )}

            {delivery === "schedule" && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="deliveryDate" label="Send date" required error={errors.deliveryDate}
                  hint="Restaurant local time">
                  <TextInput id="deliveryDate" type="date" min={todayInTimeZone()} value={deliveryDate}
                    error={errors.deliveryDate}
                    onChange={(e) => { setDeliveryDate(e.target.value); clearError("deliveryDate"); }} />
                </Field>
                <Field id="deliveryTime" label="Send time" required error={errors.deliveryTime}
                  hint="Times are in the restaurant's local timezone">
                  <TextInput id="deliveryTime" type="time" value={deliveryTime} error={errors.deliveryTime}
                    onChange={(e) => { setDeliveryTime(e.target.value); clearError("deliveryTime"); }} />
                </Field>
              </div>
            )}
            {delivery === "print" && (
              <p className="rounded-md bg-surface px-4 py-3 text-[15px]">
                After payment you get a printable card with the redemption code — no email is sent
                to {recipientName.trim() || "the recipient"}.
              </p>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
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
            <Field id="message" label="Message" optional error={errors.message}
              hint={`${message.length} / 200 characters`}>
              <TextArea id="message" value={message} maxLength={200} error={errors.message}
                placeholder="Dinner is on me — order the burnt honey tart."
                onChange={(e) => { setMessage(e.target.value); clearError("message"); }} />
            </Field>

            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
              <Button size="lg" onClick={() => void goStep3()}>Continue to payment</Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-6">
            <h2 ref={stepHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">Payment</h2>
            <Field id="buyerEmail" label="Your email (for the receipt)" required error={errors.buyerEmail}>
              <TextInput id="buyerEmail" type="email" autoComplete="email" value={buyerEmail}
                error={errors.buyerEmail} placeholder="you@example.com"
                onChange={(e) => { setBuyerEmail(e.target.value); clearError("buyerEmail"); }} />
            </Field>

            <div>
              <p id="quantity-label" className="text-sm font-semibold">How many cards?</p>
              <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby="quantity-label"
                aria-describedby={errors.quantity ? "quantity-error" : undefined}>
                <BoundButton id="quantity" aria-label="One fewer card" atBound={quantity <= 1}
                  onClick={() => { setQuantity((q) => Math.max(1, q - 1)); clearError("quantity"); }}
                  className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-secondary aria-disabled:opacity-40">
                  <Minus className="size-5" aria-hidden />
                </BoundButton>
                <span aria-live="polite" className="min-w-10 text-center text-lg font-semibold">{quantity}</span>
                <BoundButton aria-label="One more card" atBound={quantity >= 20}
                  onClick={() => { setQuantity((q) => Math.min(20, q + 1)); clearError("quantity"); }}
                  className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-secondary aria-disabled:opacity-40">
                  <Plus className="size-5" aria-hidden />
                </BoundButton>
                <span className="text-sm text-ink-muted">Same design and message on each</span>
              </div>
              {errors.quantity && (
                <p id="quantity-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.quantity}
                </p>
              )}
            </div>

            <section aria-labelledby="summary-heading" className="rounded-lg border border-line bg-surface/60 p-5">
              <h3 id="summary-heading" className="font-display text-lg font-semibold">Summary</h3>
              <dl className="mt-3 space-y-1.5 text-[15px]">
                <div className="flex justify-between gap-4">
                  <dt>{money(amount ?? 0)} gift card × {quantity}</dt>
                  <dd>{moneyExact(total)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>No service fee</dt>
                  <dd>$0</dd>
                </div>
                <div className="flex justify-between gap-4 border-t border-line pt-2 text-base font-semibold">
                  <dt>Total</dt>
                  <dd>{moneyExact(total)}</dd>
                </div>
              </dl>
              <p className="mt-2 text-sm text-ink-muted">
                {deliveryLabel} to {recipientName.trim() || "your recipient"}. Never expires.
              </p>
            </section>

            <section aria-labelledby="payment-heading" className="rounded-lg border border-line bg-surface/60 p-5">
              <h3 id="payment-heading" className="flex flex-wrap items-center gap-2 font-display text-lg font-semibold">
                <CreditCard className="size-5" aria-hidden /> Payment
                {cardPaymentUnavailable ? (
                  <Badge tone="info">Card payment unavailable</Badge>
                ) : showStripeField ? (
                  <Badge tone="info">Secure card payment</Badge>
                ) : (
                  <Badge tone="info">Demo checkout — no real payment is taken</Badge>
                )}
              </h3>
              {configured && !paymentsLoaded ? (
                <p className="mt-4 text-[15px] text-ink-muted" aria-live="polite">
                  Loading payment options…
                </p>
              ) : cardPaymentUnavailable ? (
                <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg border border-error bg-error/10 px-4 py-3 text-[15px]">
                  <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                  <span>
                    Card payment is not available in this browser yet, so this
                    gift card cannot be bought online. Please call{" "}
                    <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
                      {RESTAURANT.phone}
                    </a>{" "}
                    and we will take payment by phone.
                  </span>
                </p>
              ) : showStripeField && stripePublishableKey ? (
                <div className="mt-4">
                  <p className="mb-3 text-[15px] text-ink-muted">
                    Card payment is processed securely by Stripe — your card
                    details never touch our servers. Cards are issued once
                    payment is confirmed.
                  </p>
                  {stripeNotice && (
                    <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-lg border border-error bg-error/10 px-4 py-3 text-[15px]">
                      <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                      <p>{stripeNotice}</p>
                    </div>
                  )}
                  <Field id="gift-stripe-card" label="Card details" required>
                    <StripeCardField
                      id="gift-stripe-card"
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

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="secondary" onClick={() => setStep(2)} disabled={pendingPayment !== null}>Back</Button>
              <Button type="submit" size="lg" loading={submitting}
                disabled={paymentLocked || cardPaymentUnavailable || (configured && !paymentsLoaded)}>
                <Mail className="size-5" aria-hidden />{" "}
                {showStripeField
                  ? `Pay ${moneyExact(total)}`
                  : `Pay ${moneyExact(total)} (demo)`}
              </Button>
            </div>
          </form>
        )}
      </div>

      <div className="lg:sticky lg:top-24">
        <CardPreview design={design} amount={amount} recipientName={recipientName}
          senderName={senderName} message={message} />
        <ul className="mt-5 space-y-1.5 text-[15px] text-ink-muted">
          <li>Never expires — use it next week or next year.</li>
          <li>Partial redemption welcome; the balance stays on the card.</li>
          <li>Redeem at the table or when ordering online.</li>
        </ul>
      </div>
    </div>
  );
}
