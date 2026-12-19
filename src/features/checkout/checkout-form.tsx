"use client";
import {
  Bike, Check, CircleAlert, CircleCheck, CreditCard, Gift, Minus, Plus,
  ShieldCheck, ShoppingBasket, Sparkles, Store, TicketPercent, Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useCart } from "@/features/cart/cart-context";
import {
  apiErrorMessage, apiPost, isBackendConfigured, mapFieldErrors,
} from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { centsToDollars, dollarsToCents } from "@/lib/api/mappers";
import { readAuthSession, type AuthSession } from "@/lib/auth/session";
import { confirmationCode, countLabel, durationMinutes, formatPercent, formatPoints, money, round2 } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import type { CartItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  fetchLoyaltyAccount, fetchQuote, fetchRedeemQuote, quoteToTotals,
  validatePromo, type LoyaltyAccount, type OrderQuote,
} from "@/features/checkout/quote";
import { IdempotencyKeyHolder } from "@/features/checkout/idempotency";
import { creditsCoverOutcome, orderPaymentMethod } from "@/features/checkout/credit-total";
import {
  confirmPaymentStatus, confirmStripePayment, fetchPaymentStatus,
  fetchPaymentsConfig, parsePaymentIntent, postCreatePaymentPath,
  resolveStripePublishableKey, stripeCardUnavailable,
  type PaymentIntentInfo, type PaymentsConfig, type StripeCardHandle,
} from "@/features/payments";
import type { StripeCardFieldState } from "@/features/payments/stripe-card-field";

// Stripe Elements loads only when a publishable key is configured and
// the payment section renders — demo/non-payment bundles stay clean.
const StripeCardField = dynamic(
  () =>
    import("@/features/payments/stripe-card-field").then(
      (m) => m.StripeCardField,
    ),
  { ssr: false },
);

import {
  computeTotals, DELIVERY_FEE, FREE_DELIVERY_OVER, GIFT_BALANCE,
  POINTS_BALANCE, POINTS_TO_REDEEM, POINTS_VALUE, PROMO_CODE,
} from "@/features/checkout/totals";
import type {
  CheckoutField, CheckoutFormValues, OrderType, TipChoice,
} from "@/features/checkout/schemas";

type CheckoutErrors = Partial<Record<CheckoutField, string>>;

/** Backend CreateOrderDto — distinct from the checkout form values. */
interface CreateOrderPayload {
  type: "PICKUP" | "DELIVERY";
  guestName: string;
  guestPhone: string;
  guestEmail?: string;
  deliveryAddress?: { line1: string; city: string; postalCode: string };
  items: Array<{ menuItemId: string; quantity: number; note?: string }>;
  promoCode?: string;
  giftCardCode?: string;
  pointsToRedeem?: number;
  userId?: string;
  tipCents: number;
  paymentMethod: "CARD" | "PAY_AT_PICKUP";
}

interface OrderResponse {
  code?: string; prepMinutes?: number | null; totalCents?: number;
  loyaltyPointsEarned?: number; pointsRedeemed?: number;
  payment?: {
    paymentId?: string; clientSecret?: string | null; stub?: boolean;
  } | null;
  paymentError?: string | null;
}

interface Confirmation {
  code: string;
  etaMinutes: number;
  orderType: OrderType;
  items: CartItem[];
  total: number;
  pointsEarned: number;
  pointsRedeemed: number;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  isSample: boolean;
}

/** Order created, real Stripe payment still to confirm/verify. */
interface PendingOrderPayment {
  payment: PaymentIntentInfo;
  publishableKey: string;
  code: string;
  etaMinutes: number;
  totalCents?: number;
  loyaltyPointsEarned?: number;
  pointsRedeemed?: number;
  items: CartItem[];
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  orderType: OrderType;
}

const FIELD_IDS: Record<CheckoutField, string> = {
  guestName: "checkout-name",
  guestPhone: "checkout-phone",
  guestEmail: "checkout-email",
  street: "checkout-street",
  city: "checkout-city",
  zip: "checkout-zip",
  customTip: "checkout-custom-tip",
  cardNumber: "checkout-card-number",
  cardExpiry: "checkout-card-expiry",
  cardCvc: "checkout-card-cvc",
};
const FIELD_ORDER: readonly CheckoutField[] = [
  "guestName", "guestPhone", "guestEmail", "street", "city", "zip",
  "customTip", "cardNumber", "cardExpiry", "cardCvc",
];

function SummaryLine({
  label, value, strong, negative, note,
}: { label: string; value: string; strong?: boolean; negative?: boolean; note?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", strong && "text-lg font-bold")}>
      <span className={strong ? "" : "text-ink-muted"}>
        {label}
        {note && <span className="block text-[13px] font-normal text-ink-muted">{note}</span>}
      </span>
      <span className={cn("shrink-0 tabular-nums", negative && "font-semibold text-success")}>{value}</span>
    </div>
  );
}

export function CheckoutForm() {
  const { items, subtotal: cartSubtotal, setQty, remove, clear } = useCart();
  const { toast } = useToast();

  const [orderType, setOrderType] = useState<OrderType>("pickup");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [zip, setZip] = useState("");

  const [promoInput, setPromoInput] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoError, setPromoError] = useState<string | undefined>();
  const [giftInput, setGiftInput] = useState("");
  const [giftApplied, setGiftApplied] = useState(false);
  const [giftCode, setGiftCode] = useState("");
  const [giftError, setGiftError] = useState<string | undefined>();
  const [redeemPoints, setRedeemPoints] = useState(false);

  /* Server-priced preview (configured backend). Demo mode keeps the
     labelled sample maths in totals.ts and never calls the quote. */
  const configured = isBackendConfigured();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [loyalty, setLoyalty] = useState<LoyaltyAccount | null>(null);
  const [loyaltyError, setLoyaltyError] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentsConfig | null>(null);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [pendingPayment, setPendingPayment] =
    useState<PendingOrderPayment | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState<string | null>(null);
  const [paymentLocked, setPaymentLocked] = useState(false);
  const stripeHandleRef = useRef<StripeCardHandle | null>(null);
  const [stripeField, setStripeField] = useState<StripeCardFieldState>({
    ready: false, complete: false, error: null,
  });
  const quoteSeqRef = useRef(0);
  const idempotencyRef = useRef(new IdempotencyKeyHolder());
  useEffect(() => {
    // Hydration-safe sessionStorage read: must run after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(readAuthSession());
  }, []);
  useEffect(() => {
    if (!configured) return;
    let live = true;
    fetchPaymentsConfig()
      .then((config) => { if (live) setPayments(config); })
      .catch(() => { /* env key / post-submit guard still applies */ })
      .finally(() => { if (live) setPaymentsLoaded(true); });
    return () => { live = false; };
  }, [configured]);
  useEffect(() => {
    if (!configured || !session) return;
    let live = true;
    fetchLoyaltyAccount()
      .then((account) => { if (live) { setLoyalty(account); setLoyaltyError(null); } })
      .catch((error: unknown) => {
        if (live) setLoyaltyError(apiErrorMessage(error));
      });
    return () => { live = false; };
  }, [configured, session]);

  const [tipChoice, setTipChoice] = useState<TipChoice>(null);
  const [customTip, setCustomTip] = useState("");

  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [declined, setDeclined] = useState(false);

  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null);
  // Move focus to the confirmation heading (matches reservation/gift-card
  // success states) instead of dropping it to <body> when the form unmounts.
  useEffect(() => { if (confirmation) confirmationHeadingRef.current?.focus(); }, [confirmation]);
  const submittingRef = useRef(false);

  /* ---------- Money maths: promo → gift → points ----------
     Demo: labelled sample maths (totals.ts, unit-tested).
     Configured: the server quote is the only pricing truth; client
     totals are never shown. The quote refetches debounced whenever
     cart, order type, promo/gift/points or tip changes. */
  const demoTotals = useMemo(
    () =>
      computeTotals({
        cartSubtotal, promoApplied, orderType, tipChoice, customTip,
        giftApplied, redeemPoints,
      }),
    [cartSubtotal, promoApplied, orderType, tipChoice, customTip, giftApplied, redeemPoints],
  );
  const redeemBlock = loyalty?.redeemPoints ?? POINTS_TO_REDEEM;
  const pointsEligible = configured
    ? Boolean(session && loyalty && redeemBlock > 0 &&
        loyalty.pointsBalance >= redeemBlock)
    : demoTotals.pointsEligible;
  const totals = configured
    ? quote
      ? quoteToTotals(quote, pointsEligible)
      : {
          subtotal: 0, promo: 0, afterPromo: 0, delivery: 0, tax: 0,
          tip: 0, gift: 0, points: 0, pointsEligible, total: 0,
        }
    : demoTotals;
  const tipDollars =
    tipChoice === "custom"
      ? Math.max(0, Number.parseFloat(customTip) || 0)
      : typeof tipChoice === "number"
        ? round2((quote?.subtotal ?? cartSubtotal) * (tipChoice / 100))
        : 0;
  const itemsKey = JSON.stringify(items.map((i) => [i.dishId, i.qty, i.note ?? ""]));

  useEffect(() => {
    if (!configured || items.length === 0) return;
    const seq = ++quoteSeqRef.current;
    const timer = setTimeout(() => {
      setQuoteLoading(true);
      fetchQuote({
        orderType,
        items,
        promoCode: promoApplied ? promoCode : undefined,
        giftCardCode: giftApplied ? giftCode : undefined,
        userId: session?.user.id,
        pointsToRedeem: redeemPoints && session ? redeemBlock : undefined,
        tipDollars,
      })
        .then((next) => {
          if (quoteSeqRef.current !== seq) return;
          setQuote(next);
          setQuoteError(null);
          if (next?.promoNotApplied) {
            // Valid code, zero benefit: server did not use it.
            setPromoApplied(false);
            setPromoError(next.promoNotApplied);
          }
        })
        .catch((error: unknown) => {
          if (quoteSeqRef.current !== seq) return;
          const fields = mapFieldErrors(error);
          const message = apiErrorMessage(error);
          setQuoteError(message);
          if (fields.promoCode) {
            setPromoApplied(false);
            setPromoError(fields.promoCode);
          }
          if (fields.giftCardCode) {
            setGiftApplied(false);
            setGiftError(fields.giftCardCode);
          }
          if (fields.pointsToRedeem) {
            setRedeemPoints(false);
            toast(fields.pointsToRedeem, "error");
          }
          if (!fields.promoCode && !fields.giftCardCode && !fields.pointsToRedeem) {
            setQuote(null);
          }
        })
        .finally(() => {
          if (quoteSeqRef.current === seq) setQuoteLoading(false);
        });
    }, 400);
    return () => clearTimeout(timer);
    // items identity is covered by itemsKey; toast is stable enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    configured, itemsKey, orderType, promoApplied, promoCode, quoteRetry,
    giftApplied, giftCode, redeemPoints, session, redeemBlock, tipDollars,
  ]);

  const publishableKey =
    configured && paymentsLoaded
      ? resolveStripePublishableKey(payments)
      : null;
  const cardPaymentUnavailable =
    totals.total > 0 &&
    configured &&
    paymentsLoaded &&
    stripeCardUnavailable(payments);
  const realStripePayment =
    totals.total > 0 && publishableKey !== null && !cardPaymentUnavailable;
  const showStripeField = realStripePayment || pendingPayment !== null;
  const stripePublishableKey =
    publishableKey ?? pendingPayment?.publishableKey ?? null;
  const paymentsLoading = configured && !paymentsLoaded && totals.total > 0;

  /* ---------- Promo / gift handlers ----------
     Demo: labelled sample codes. Configured: promo is validated by
     POST /public/promotions/validate against the server subtotal and
     gift cards by the server quote; exact backend errors are shown. */
  async function applyPromo() {
    const code = promoInput.trim();
    if (!code) {
      setPromoError("Enter a promo code, or leave this blank and continue.");
      document.getElementById("checkout-promo")?.focus();
      return;
    }
    if (!configured) {
      if (code.toUpperCase() !== PROMO_CODE) {
        setPromoError(`"${code.toUpperCase()}" isn't a valid promo code — check the spelling and try again.`);
        document.getElementById("checkout-promo")?.focus();
        return;
      }
      setPromoError(undefined);
      setPromoCode(PROMO_CODE);
      setPromoApplied(true);
      toast(`${PROMO_CODE} applied — 10% off your subtotal.`);
      return;
    }
    try {
      const result = await validatePromo({
        code,
        subtotalCents: quote?.subtotalCents ?? dollarsToCents(cartSubtotal),
        deliveryFeeCents: quote ? dollarsToCents(quote.deliveryFee) : undefined,
        orderType,
      });
      setPromoError(undefined);
      setPromoCode(result?.code || code);
      setPromoApplied(true);
      toast(result?.message || `Promo code "${code}" applied.`);
    } catch (error) {
      setPromoError(apiErrorMessage(error));
      document.getElementById("checkout-promo")?.focus();
    }
  }

  async function applyGift() {
    const code = giftInput.trim();
    if (!code) {
      setGiftError("Enter a gift card code, or leave this blank and continue.");
      document.getElementById("checkout-gift")?.focus();
      return;
    }
    if (!configured) {
      if (!/^EO-GIFT-\d{4}$/.test(code.toUpperCase())) {
        setGiftError("Gift card codes look like EO-GIFT-1234 — check the code and try again.");
        document.getElementById("checkout-gift")?.focus();
        return;
      }
      setGiftError(undefined);
      setGiftCode(code.toUpperCase());
      setGiftApplied(true);
      toast(`Gift card applied — ${money(GIFT_BALANCE)} sample balance.`);
      return;
    }
    try {
      const next = await fetchQuote({
        orderType,
        items,
        promoCode: promoApplied ? promoCode : undefined,
        giftCardCode: code,
        userId: session?.user.id,
        pointsToRedeem: redeemPoints && session ? redeemBlock : undefined,
        tipDollars,
      });
      if (!next?.giftCard) {
        setGiftError("That gift card could not be applied to this order.");
        return;
      }
      setGiftError(undefined);
      setGiftCode(code);
      setGiftApplied(true);
      setQuote(next);
      setQuoteError(null);
      toast(
        `Gift card applied — ${money(next.giftCard.applied)} of ` +
          `${money(next.giftCard.balance)} balance used.`,
      );
    } catch (error) {
      const fields = mapFieldErrors(error);
      setGiftError(fields.giftCardCode ?? apiErrorMessage(error));
      document.getElementById("checkout-gift")?.focus();
    }
  }

  /* Points: configured + signed in, redeem-quote validates the real
     balance before the quote includes pointsToRedeem. */
  async function togglePoints() {
    if (redeemPoints) {
      setRedeemPoints(false);
      return;
    }
    if (configured && session) {
      try {
        await fetchRedeemQuote(redeemBlock);
      } catch (error) {
        toast(apiErrorMessage(error), "error");
        return;
      }
    }
    setRedeemPoints(true);
  }

  /* ---------- Stripe payment (real intent) ---------- */
  function finalizePaidOrder(pending: PendingOrderPayment) {
    idempotencyRef.current.reset();
    setPendingPayment(null);
    setStripeError(null);
    setStripeNotice(null);
    setConfirmation({
      code: pending.code,
      etaMinutes: pending.etaMinutes,
      orderType: pending.orderType,
      items: pending.items,
      total: centsToDollars(pending.totalCents),
      pointsEarned: pending.loyaltyPointsEarned ?? 0,
      pointsRedeemed: pending.pointsRedeemed ?? 0,
      guestName: pending.guestName,
      guestPhone: pending.guestPhone,
      guestEmail: pending.guestEmail,
      isSample: false,
    });
    clear();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * Confirm the created order's PaymentIntent with the mounted card
   * Element, then verify with the backend. Only a backend PAID shows
   * the confirmation; a decline keeps the Element mounted for a retry
   * against the SAME order (never a duplicate), processing locks the
   * pay button so the guest cannot pay twice.
   */
  async function attemptStripePayment(pending: PendingOrderPayment) {
    const handle = stripeHandleRef.current;
    if (!handle || !pending.payment.clientSecret || !pending.payment.paymentId) {
      setStripeNotice(
        `Order ${pending.code} is created — enter your card below to ` +
          `finish paying and confirm it.`,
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
        name: pending.guestName,
        email: pending.guestEmail || undefined,
        phone: pending.guestPhone,
      },
      confirmStatus: confirmPaymentStatus,
      fetchStatus: fetchPaymentStatus,
    });
    if (outcome.kind === "paid") {
      finalizePaidOrder(pending);
    } else if (outcome.kind === "declined" || outcome.kind === "failed") {
      // Stripe's / the backend's exact message; retry on same order.
      setStripeError(outcome.message);
      document.getElementById("checkout-stripe-card")?.scrollIntoView({
        behavior: "smooth", block: "center",
      });
    } else {
      setPaymentLocked(true);
      setStripeNotice(
        `Order ${pending.code}: ${outcome.message} ` +
          `Questions? Call ${RESTAURANT.phone}.`,
      );
    }
  }

  /* ---------- Submit ---------- */
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;

    const needsCard = totals.total > 0;
    if (pendingPayment) {
      // Retry payment for the already-created order only — resubmitting
      // the form must never create a second order.
      if (paymentLocked) return;
      if (!stripeField.complete) {
        setStripeError(
          stripeField.error ??
            "Enter your card details to finish paying for this order.",
        );
        return;
      }
      submittingRef.current = true;
      setSubmitting(true);
      try {
        await attemptStripePayment(pendingPayment);
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }
    if (paymentsLoading) {
      toast("Still loading payment options — one moment, then try again.", "error");
      return;
    }
    if (realStripePayment && !stripeField.complete) {
      setStripeError(
        stripeField.error ??
          "Enter your card details — card payment is processed securely by Stripe.",
      );
      document.getElementById("checkout-stripe-card")?.scrollIntoView({
        behavior: "smooth", block: "center",
      });
      return;
    }
    if (configured && (!quote || quoteError)) {
      toast(quoteError ?? "Still pricing your order — one moment, then try again.", "error");
      return;
    }
    // Zod schema loads on first validation, not in the initial bundle.
    const [{ checkoutSchema }, { fieldErrors }] = await Promise.all([
      import("@/features/checkout/schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const schema = checkoutSchema({
      orderType,
      tipChoice,
      needsCard: needsCard && !cardPaymentUnavailable && !realStripePayment,
    });

    const values: CheckoutFormValues = {
      guestName, guestPhone, guestEmail, street, city, zip,
      customTip, cardNumber, cardExpiry, cardCvc,
    };
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      const first = FIELD_ORDER.find((k) => errs[k]);
      if (first) {
        const el = document.getElementById(FIELD_IDS[first]);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.focus({ preventScroll: true });
      }
      return;
    }
    setErrors({});

    /* Demo decline simulation: any card ending 0002 (demo mode only;
       configured stub payments complete via confirm-status). */
    if (!configured && needsCard && cardNumber.replace(/\D/g, "").endsWith("0002")) {
      setDeclined(true);
      const el = document.getElementById(FIELD_IDS.cardNumber);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    setDeclined(false);

    submittingRef.current = true;
    setSubmitting(true);
    const fallback = {
      code: confirmationCode("EO-ORD"),
      etaMinutes: orderType === "delivery" ? 45 : 25,
    };
    try {
      // Backend CreateOrderDto: server-priced (no client totals/prices),
      // integer cents, PICKUP|DELIVERY, CARD|PAY_AT_PICKUP. Points
      // redemption requires the signed-in owner (userId + matching
      // phone), so it is only sent with a real session.
      const liveSession = readAuthSession();
      const redeem = configured
        ? redeemPoints && liveSession
          ? redeemBlock
          : 0
        : totals.points > 0 && liveSession
          ? POINTS_TO_REDEEM
          : 0;
      // One Idempotency-Key per checkout intent: retries of this exact
      // cart/attempt replay on the backend instead of duplicating the
      // order; any cart/promo/gift/points/tip change mints a new key,
      // and success resets it.
      const idempotencyKey = idempotencyRef.current.keyFor(
        JSON.stringify([
          itemsKey, orderType, promoApplied ? promoCode : "",
          giftApplied ? giftCode : "", redeem, dollarsToCents(totals.tip),
          guestPhone.trim(),
        ]),
      );
      const payload: CreateOrderPayload = {
          type: orderType === "delivery" ? "DELIVERY" : "PICKUP",
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim() || undefined,
          ...(orderType === "delivery"
            ? { deliveryAddress: { line1: street.trim(), city: city.trim(), postalCode: zip.trim() } }
            : {}),
          items: items.map((i) => ({
            menuItemId: i.dishId, quantity: i.qty,
            note: i.note || undefined,
          })),
          promoCode: promoApplied
            ? configured
              ? promoCode
              : PROMO_CODE
            : undefined,
          giftCardCode: giftApplied
            ? configured
              ? giftCode
              : giftInput.trim().toUpperCase()
            : undefined,
          ...(redeem && liveSession
            ? { pointsToRedeem: redeem, userId: liveSession.user.id }
            : {}),
          tipCents: dollarsToCents(totals.tip),
          // Credits cover the total (needsCard false): configured
          // mode sends CARD — the backend marks a zero-total order
          // PAID and creates no card intent, while PAY_AT_PICKUP is
          // rejected for delivery. See credit-total.ts.
          paymentMethod: orderPaymentMethod({
            configured, totalDollars: totals.total,
          }),
      };
      const { data, isSample } = await apiPost<OrderResponse>(
        ENDPOINTS.orders,
        payload,
        { code: fallback.code, prepMinutes: fallback.etaMinutes },
        { idempotencyKey },
      );
      // Payment completion by intent kind. Stub intents complete via
      // confirm-status (labelled demo). A real intent with a
      // publishable key + clientSecret is confirmed with Stripe
      // Elements and verified with the backend — only then is the
      // order paid. Anything else is honestly not paid: say so, keep
      // the idempotency key so a retry replays this order, never fake.
      if (
        creditsCoverOutcome({
          isSample,
          quotedTotalDollars: totals.total,
          responseTotalCents: data.totalCents,
        }) === "unpaid-repriced"
      ) {
        // Credits covered the quote but the server re-priced above
        // zero (balance changed mid-checkout): the order exists but
        // is NOT paid — never show the paid confirmation.
        toast(
          `Order ${data.code ?? fallback.code} was created, but your gift card / points no longer cover the full total, so it is not paid yet — please call ${RESTAURANT.phone} to finish paying.`,
          "error",
        );
        return;
      }
      const payment = parsePaymentIntent(data.payment);
      const paymentPath =
        isSample || !needsCard
          ? "none"
          : postCreatePaymentPath(payment, publishableKey);
      if (!isSample && needsCard && data.paymentError) {
        toast(data.paymentError, "error");
        return;
      }
      if (paymentPath === "stub" && payment?.paymentId) {
        await confirmPaymentStatus(payment.paymentId);
      } else if (paymentPath === "stripe" && payment && publishableKey) {
        const pending: PendingOrderPayment = {
          payment,
          publishableKey,
          code: data.code ?? fallback.code,
          etaMinutes: durationMinutes(data.prepMinutes ?? Number.NaN) ?? fallback.etaMinutes,
          totalCents: data.totalCents,
          loyaltyPointsEarned: data.loyaltyPointsEarned,
          pointsRedeemed: data.pointsRedeemed,
          items: items.map((i) => ({
            ...i,
            price: quote
              ? (quote.items.find((q) => q.menuItemId === i.dishId)?.unitPrice ?? i.price)
              : i.price,
          })),
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim(),
          orderType,
        };
        setPendingPayment(pending);
        await attemptStripePayment(pending);
        return;
      } else if (
        paymentPath === "unavailable" ||
        (!isSample && needsCard && !payment && (data.totalCents ?? 0) > 0)
      ) {
        toast(
          `Order ${data.code ?? fallback.code} was created but card payment ` +
            `could not be completed in this browser — please call ` +
            `${RESTAURANT.phone} to finish paying.`,
          "error",
        );
        return;
      }
      idempotencyRef.current.reset();
      setConfirmation({
        code: data.code ?? fallback.code,
        etaMinutes: durationMinutes(data.prepMinutes ?? Number.NaN) ?? fallback.etaMinutes,
        orderType,
        items: items.map((i) => ({
          ...i,
          price:
            !isSample && quote
              ? (quote.items.find((q) => q.menuItemId === i.dishId)?.unitPrice ?? i.price)
              : i.price,
        })),
        total: isSample ? totals.total : centsToDollars(data.totalCents),
        pointsEarned: isSample
          ? Math.floor(totals.total)
          : (data.loyaltyPointsEarned ?? 0),
        pointsRedeemed: isSample
          ? (totals.points > 0 ? POINTS_TO_REDEEM : 0)
          : (data.pointsRedeemed ?? 0),
        guestName: guestName.trim(),
        guestPhone: guestPhone.trim(),
        guestEmail: guestEmail.trim(),
        isSample,
      });
      clear();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      const fields = mapFieldErrors(error);
      if (fields.promoCode) setPromoError(fields.promoCode);
      if (fields.giftCardCode) setGiftError(fields.giftCardCode);
      setErrors(fields);
      toast(apiErrorMessage(error), "error");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  /* ---------- Confirmation ---------- */
  if (confirmation) {
    const steps = confirmation.orderType === "delivery"
      ? ["Order received", "Preparing", "On its way", "Delivered"]
      : ["Order received", "Preparing", "Ready for pickup", "Picked up"];
    const newBalance =
      (loyalty?.pointsBalance ?? POINTS_BALANCE) -
      confirmation.pointsRedeemed + confirmation.pointsEarned;
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-lg border border-line bg-background p-6 text-center shadow-sm sm:p-10">
          <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
          <h2 ref={confirmationHeadingRef} tabIndex={-1} className="mt-4 font-display text-3xl font-semibold outline-none sm:text-4xl">
            Order confirmed, {confirmation.guestName.split(" ")[0]}
          </h2>
          <p className="mt-2 text-lg text-ink-muted">
            {confirmation.orderType === "delivery"
              ? `Arriving in ~${countLabel(confirmation.etaMinutes, "minute")}`
              : `Ready for pickup in ~${countLabel(confirmation.etaMinutes, "minute")}`}{" "}
            at {RESTAURANT.address}.
          </p>
          <p className="mt-4 inline-block rounded-full bg-surface px-5 py-2 font-display text-2xl font-bold tracking-wide">
            {confirmation.code}
          </p>
          <p className="mt-3 text-[15px] text-ink-muted">
            We&apos;ll text updates to {confirmation.guestPhone}
            {confirmation.guestEmail
              ? ` and email your receipt to ${confirmation.guestEmail}.`
              : ". No email given, so no emailed receipt — keep this code handy."}
          </p>
          {confirmation.isSample && (
            <div className="mt-4"><SampleBadge /></div>
          )}

          {/* Tracking steps */}
          <ol className="mt-8 grid grid-cols-4 gap-1" aria-label="Order progress">
            {steps.map((step, i) => (
              <li key={step} className="flex flex-col items-center gap-2 text-center">
                <span
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full border-2 text-sm font-bold",
                    i === 0
                      ? "border-success bg-success text-on-status"
                      : i === 1
                        ? "border-gold-text bg-surface text-gold-text"
                        : "border-line text-ink-muted",
                  )}
                  aria-current={i === 1 ? "step" : undefined}
                >
                  {i === 0 ? <Check className="size-4" aria-hidden /> : i + 1}
                </span>
                <span className={cn("text-[12.5px] leading-tight", i <= 1 ? "font-semibold" : "text-ink-muted")}>
                  {step}
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-8 space-y-2 border-t border-line pt-5 text-left">
            {confirmation.items.map((i) => (
              <div key={i.dishId} className="flex items-baseline justify-between gap-4 text-[15px]">
                <span>{i.qty} × {i.name}{i.note ? <span className="block text-sm text-ink-muted">“{i.note}”</span> : null}</span>
                <span className="shrink-0 tabular-nums">{money(round2(i.price * i.qty))}</span>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3 text-lg font-bold">
              <span>Total paid</span>
              <span className="tabular-nums">{money(confirmation.total)}</span>
            </div>
          </div>
        </div>

        {/* Loyalty claim card */}
        <div className="on-dark rounded-lg bg-secondary p-6 text-on-dark sm:p-8">
          <p className="eyebrow">Ember points</p>
          <h3 className="mt-2 font-display text-2xl font-semibold">
            You earned {countLabel(confirmation.pointsEarned, "point")}
          </h3>
          <p className="mt-2 text-on-dark/80">
            {confirmation.pointsRedeemed > 0
              ? `After redeeming ${countLabel(confirmation.pointsRedeemed, "point")} on this order, your ${confirmation.isSample ? "sample " : ""}balance is ${countLabel(newBalance, "point")}. `
              : `Your ${confirmation.isSample ? "sample " : ""}balance is now ${countLabel(newBalance, "point")}. `}
            {countLabel(redeemBlock, "point")} = {money(loyalty?.redeemValue ?? POINTS_VALUE)} off a future order. Claim them with
            the phone number you ordered with — no password needed.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <ButtonLink href="/loyalty">Claim &amp; see points</ButtonLink>
            {confirmation.isSample && <SampleBadge />}
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink href={`/track?code=${encodeURIComponent(confirmation.code)}`} variant="secondary">Track this order</ButtonLink>
          <ButtonLink href="/menu" variant="secondary">Back to menu</ButtonLink>
          <ButtonLink href="/" variant="ghost">Home</ButtonLink>
        </div>
      </div>
    );
  }

  /* ---------- Empty cart ---------- */
  if (items.length === 0) {
    return (
      <EmptyState headingLevel={2}
        icon={<ShoppingBasket className="size-12" aria-hidden />}
        title="Your order is empty"
        line="Add something from the hearth first — checkout takes a minute, no account needed."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <ButtonLink href="/menu">View menu</ButtonLink>
            <ButtonLink href="/reservations" variant="secondary">Reserve a table</ButtonLink>
          </div>
        }
      />
    );
  }

  const deliveryFeeDisplay = configured && quote ? quote.delivery.fee : DELIVERY_FEE;
  const freeDeliveryThreshold = configured
    ? (quote?.delivery.freeDeliveryThreshold ?? null)
    : FREE_DELIVERY_OVER;
  const freeDeliveryGap =
    freeDeliveryThreshold !== null
      ? round2(freeDeliveryThreshold - totals.afterPromo)
      : 0;
  const fmt = (value: number) =>
    configured && !quote ? "—" : money(value);

  return (
    <form onSubmit={onSubmit} noValidate className="grid items-start gap-8 lg:grid-cols-[1fr_420px]">
      {/* ------------ Left: form ------------ */}
      <div className="space-y-8">
        {/* Order type */}
        <fieldset>
          <legend className="font-display text-2xl font-semibold">Pickup or delivery?</legend>
          <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Order type">
            {([
              { id: "pickup" as const, icon: Store, title: "Pickup", line: `Ready in ~25 min · ${RESTAURANT.address}` },
              { id: "delivery" as const, icon: Bike, title: "Delivery", line: freeDeliveryThreshold !== null
                  ? `${fmt(deliveryFeeDisplay)} fee · free over ${money(freeDeliveryThreshold)} · ~45 min`
                  : `${fmt(deliveryFeeDisplay)} fee · ~45 min` },
            ]).map((opt) => {
              const active = orderType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setOrderType(opt.id)}
                  className={cn(
                    "min-h-11 rounded-lg border-[1.5px] p-4 text-left transition-colors",
                    active ? "border-gold-text bg-surface" : "border-line bg-background hover:border-gold-text",
                  )}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <opt.icon className="size-5 text-gold-text" aria-hidden /> {opt.title}
                    {active && <Check className="ml-auto size-5 text-success" aria-hidden />}
                  </span>
                  <span className="mt-1 block text-sm text-ink-muted">{opt.line}</span>
                </button>
              );
            })}
          </div>
          {orderType === "delivery" && (
            <div className="mt-3 rounded-lg border border-line bg-background px-4 py-3 text-[15px]">
              {(freeDeliveryThreshold !== null && totals.delivery === 0 && quote !== null) || (!configured && totals.delivery === 0) ? (
                <p className="flex items-center gap-2 font-medium text-success">
                  <CircleCheck className="size-5 shrink-0" aria-hidden />
                  Free delivery unlocked — your order is over {money(freeDeliveryThreshold ?? FREE_DELIVERY_OVER)} after promo.
                </p>
              ) : freeDeliveryThreshold === null ? (
                <p>
                  Delivery fee {fmt(totals.delivery)}
                  {quote?.delivery.minimum
                    ? ` · minimum order ${money(quote.delivery.minimum)} after discounts`
                    : ""}
                  .
                </p>
              ) : (
                <>
                  <p>
                    Add <strong>{money(freeDeliveryGap)}</strong> more (after promo) for free delivery.
                  </p>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-surface"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={freeDeliveryThreshold}
                    aria-valuenow={Math.min(freeDeliveryThreshold, totals.afterPromo)}
                    aria-label="Progress to free delivery"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${Math.min(100, (totals.afterPromo / freeDeliveryThreshold) * 100)}%` }}
                    />
                  </div>
                </>
              )}
              {!configured && (
                <p className="mt-1.5 text-sm text-ink-muted">Delivery fee is sample pricing. <SampleBadge /></p>
              )}
            </div>
          )}
        </fieldset>

        {/* Guest details */}
        <fieldset>
          <legend className="font-display text-2xl font-semibold">Your details</legend>
          <p className="mt-1 text-[15px] text-ink-muted">Guest checkout — no account, no password.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field id={FIELD_IDS.guestName} label="Full name" required error={errors.guestName}>
              <TextInput
                id={FIELD_IDS.guestName} autoComplete="name" placeholder="e.g. Maya Rahman"
                value={guestName} error={errors.guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </Field>
            <Field id={FIELD_IDS.guestPhone} label="Phone" required error={errors.guestPhone}
              hint={!errors.guestPhone ? "We text your confirmation and updates here." : undefined}>
              <TextInput
                id={FIELD_IDS.guestPhone} type="tel" autoComplete="tel" inputMode="tel"
                placeholder="+1 555 010 2211"
                value={guestPhone} error={errors.guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field id={FIELD_IDS.guestEmail} label="Email" optional error={errors.guestEmail}
                hint={!errors.guestEmail && guestEmail.trim() === ""
                  ? "Without an email we can't send a receipt — we'll text your confirmation instead."
                  : undefined}>
                <TextInput
                  id={FIELD_IDS.guestEmail} type="email" autoComplete="email"
                  placeholder="name@example.com"
                  value={guestEmail} error={errors.guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                />
              </Field>
            </div>
          </div>
        </fieldset>

        {/* Delivery address */}
        {orderType === "delivery" && (
          <fieldset>
            <legend className="font-display text-2xl font-semibold">Delivery address</legend>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field id={FIELD_IDS.street} label="Street address" required error={errors.street}>
                  <TextInput
                    id={FIELD_IDS.street} autoComplete="street-address" placeholder="e.g. 128 Hearth Lane, Apt 4"
                    value={street} error={errors.street}
                    onChange={(e) => setStreet(e.target.value)}
                  />
                </Field>
              </div>
              <Field id={FIELD_IDS.city} label="City" required error={errors.city}>
                <TextInput
                  id={FIELD_IDS.city} autoComplete="address-level2" placeholder="e.g. Downtown"
                  value={city} error={errors.city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </Field>
              <Field id={FIELD_IDS.zip} label="ZIP code" required error={errors.zip}
                hint={!errors.zip ? "Sample radius check: any 5-digit ZIP is accepted in this demo." : undefined}>
                <TextInput
                  id={FIELD_IDS.zip} autoComplete="postal-code" inputMode="numeric"
                  placeholder="10001" maxLength={5}
                  value={zip} error={errors.zip}
                  onChange={(e) => setZip(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
                />
              </Field>
            </div>
          </fieldset>
        )}

        {/* Savings */}
        <fieldset>
          <legend className="font-display text-2xl font-semibold">Savings</legend>
          <p className="mt-1 text-[15px] text-ink-muted">
            Stacking order: promo first, then gift card, then points.
          </p>
          <div className="mt-4 space-y-5">
            {/* Promo */}
            {promoApplied ? (
              <p className="flex flex-wrap items-center gap-2 rounded-lg border border-success/50 bg-success/10 px-4 py-3 text-[15px] font-medium">
                <TicketPercent className="size-5 text-success" aria-hidden />
                {configured
                  ? `${promoCode} applied — ${money(totals.promo)} off.`
                  : `${PROMO_CODE} applied — 10% off (${money(totals.promo)}).`}
                <button type="button" onClick={() => { setPromoApplied(false); setPromoCode(""); setPromoInput(""); }}
                  className="ml-auto inline-flex min-h-11 items-center px-2 font-semibold text-gold-text underline-offset-4 hover:underline">
                  Remove
                </button>
              </p>
            ) : (
              <Field id="checkout-promo" label="Promo code" optional error={promoError}
                hint={!promoError && !configured ? `Sample promo: try ${PROMO_CODE} for 10% off.` : undefined}>
                <div className="flex gap-2">
                  <TextInput
                    id="checkout-promo" autoComplete="off" spellCheck={false} placeholder="e.g. EMBER10" autoCapitalize="characters"
                    value={promoInput} error={promoError}
                    onChange={(e) => setPromoInput(e.target.value)}
                    className="min-w-0 flex-1 uppercase"
                  />
                  <Button type="button" variant="secondary" onClick={() => void applyPromo()} className="shrink-0">
                    Apply
                  </Button>
                </div>
              </Field>
            )}

            {/* Gift card */}
            {giftApplied ? (
              <p className="flex flex-wrap items-center gap-2 rounded-lg border border-success/50 bg-success/10 px-4 py-3 text-[15px] font-medium">
                <Gift className="size-5 text-success" aria-hidden />
                Gift card applied — {money(totals.gift)} of{" "}
                {money(configured && quote?.giftCard ? quote.giftCard.balance : GIFT_BALANCE)}
                {configured ? " balance" : " sample balance"} used.
                <button type="button" onClick={() => { setGiftApplied(false); setGiftCode(""); setGiftInput(""); }}
                  className="ml-auto inline-flex min-h-11 items-center px-2 font-semibold text-gold-text underline-offset-4 hover:underline">
                  Remove
                </button>
              </p>
            ) : (
              <Field id="checkout-gift" label="Gift card code" optional error={giftError}
                hint={!giftError && !configured ? "Sample: any EO-GIFT-#### code carries a $25 balance in this demo." : undefined}>
                <div className="flex gap-2">
                  <TextInput
                    id="checkout-gift" autoComplete="off" spellCheck={false} placeholder="EO-GIFT-1234" autoCapitalize="characters"
                    value={giftInput} error={giftError}
                    onChange={(e) => setGiftInput(e.target.value)}
                    className="min-w-0 flex-1 uppercase"
                  />
                  <Button type="button" variant="secondary" onClick={() => void applyGift()} className="shrink-0">
                    Apply
                  </Button>
                </div>
              </Field>
            )}

            {/* Points */}
            <div className="rounded-lg border border-line bg-background px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <Sparkles className="size-5 shrink-0 text-gold-text" aria-hidden />
                <p className="min-w-0 flex-1 text-[15px]">
                  <strong>Ember points:</strong>{" "}
                  {configured
                    ? session
                      ? loyalty
                        ? `${formatPoints(loyalty.pointsBalance)} balance`
                        : loyaltyError ?? "Loading your points…"
                      : "sign in to redeem points"
                    : `${formatPoints(POINTS_BALANCE)} balance`}
                  {!configured && <SampleBadge className="ml-1" />}
                  <span className="block text-sm text-ink-muted">
                    Redeem {formatPoints(redeemBlock)} for{" "}
                    {money(loyalty?.redeemValue ?? POINTS_VALUE)} off.
                    {!configured && !totals.pointsEligible &&
                      ` Available once your order reaches ${money(POINTS_VALUE)} after promo.`}
                    {configured && session && loyalty && !totals.pointsEligible &&
                      ` You need ${formatPoints(redeemBlock)} to redeem.`}
                  </span>
                </p>
                <button
                  type="button"
                  aria-pressed={redeemPoints && totals.pointsEligible}
                  aria-disabled={!totals.pointsEligible || undefined}
                  onClick={() => { if (!totals.pointsEligible) return; void togglePoints(); }}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center rounded-full border-[1.5px] px-5 py-2 text-[15px] font-semibold transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
                    redeemPoints && totals.pointsEligible
                      ? "border-secondary bg-secondary text-on-dark"
                      : "border-secondary text-ink hover:bg-secondary hover:text-on-dark",
                  )}
                >
                  {redeemPoints && totals.pointsEligible
                    ? `Redeeming −${money(loyalty?.redeemValue ?? POINTS_VALUE)}`
                    : `Redeem ${formatPoints(redeemBlock)}`}
                </button>
              </div>
            </div>
          </div>
        </fieldset>

        {/* Tip */}
        <fieldset>
          <legend className="font-display text-2xl font-semibold">Tip the team</legend>
          <p className="mt-1 text-[15px] text-ink-muted">
            Calculated on the subtotal ({money(totals.subtotal)}) before tax and fees. 100% goes to
            the team. Nothing is pre-selected — your call.
          </p>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Tip amount">
            {([
              { id: "none" as const, label: "No tip" },
              ...RESTAURANT.tipPresets.map((pct) => ({
                id: pct,
                label: `${pct}% · ${money(round2(totals.subtotal * (pct / 100)))}`,
              })),
              { id: "custom" as const, label: "Custom" },
            ]).map((opt) => {
              const active = tipChoice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTipChoice(opt.id)}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border-[1.5px] px-4 py-2 text-[15px] font-semibold transition-colors",
                    active
                      ? "border-secondary bg-secondary text-on-dark"
                      : "border-line bg-background hover:border-gold-text",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {tipChoice === "custom" && (
            <div className="mt-4 max-w-xs">
              <Field id={FIELD_IDS.customTip} label="Custom tip ($)" required error={errors.customTip}>
                <TextInput
                  id={FIELD_IDS.customTip} inputMode="decimal" placeholder="e.g. 5.00"
                  value={customTip} error={errors.customTip}
                  onChange={(e) => setCustomTip(e.target.value.replace(/[^\d.]/g, ""))}
                />
              </Field>
            </div>
          )}
        </fieldset>

        {/* Payment */}
        <fieldset>
          <legend className="flex flex-wrap items-center gap-3 font-display text-2xl font-semibold">
            Payment{" "}
            {cardPaymentUnavailable ? (
              <Badge tone="info">Card payment unavailable</Badge>
            ) : showStripeField ? (
              <Badge tone="info">Secure card payment</Badge>
            ) : (
              <Badge tone="info">Demo payment</Badge>
            )}
          </legend>
          {paymentsLoading ? (
            <p className="mt-4 text-[15px] text-ink-muted" aria-live="polite">
              Loading payment options…
            </p>
          ) : configured && !quote && !pendingPayment ? (
            <p className="mt-4 text-[15px] text-ink-muted" aria-live="polite">
              {quoteError ?? "Pricing your order…"}
            </p>
          ) : totals.total <= 0 && !pendingPayment ? (
            <p className="mt-4 flex items-start gap-2.5 rounded-lg border border-success/50 bg-success/10 px-4 py-3 text-[15px] font-medium">
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              Your gift card and points cover this order in full — no card needed.
            </p>
          ) : (
            <>
              {cardPaymentUnavailable ? (
                <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg border border-error bg-error/10 px-4 py-3 text-[15px]">
                  <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                  <span>
                    Card payment is not available in this browser yet, so this
                    order cannot be completed online. Please call{" "}
                    <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
                      {RESTAURANT.phone}
                    </a>{" "}
                    and we will take your order and payment by phone.
                  </span>
                </p>
              ) : showStripeField ? (
              <p className="mt-1 flex items-start gap-2 text-[15px] text-ink-muted">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold-text" aria-hidden />
                <span>
                  Card payment is processed securely by Stripe — your card
                  details never touch our servers.
                  {pendingPayment
                    ? ` Order ${pendingPayment.code} is created; finish paying to confirm it.`
                    : ""}
                </span>
              </p>
              ) : (
              <p className="mt-1 flex items-start gap-2 text-[15px] text-ink-muted">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold-text" aria-hidden />
                <span>
                  Portfolio demo — nothing is charged. Use any 16-digit number; a card ending{" "}
                  <strong>0002</strong> simulates a decline.
                </span>
              </p>
              )}
              {stripeNotice && (
                <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg border border-error bg-error/10 px-4 py-3 text-[15px]">
                  <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                  <p>{stripeNotice}</p>
                </div>
              )}
              {!cardPaymentUnavailable && !showStripeField && declined && (
                <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg border border-error bg-error/10 px-4 py-3 text-[15px]">
                  <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
                  <p>
                    <strong>Your card was declined.</strong> Try another card — you have not been
                    charged, and placing the order again will not create a duplicate charge.
                  </p>
                </div>
              )}
              {!cardPaymentUnavailable && showStripeField && stripePublishableKey && (
              <div className="mt-4">
                <Field id="checkout-stripe-card" label="Card details" required>
                  <StripeCardField
                    id="checkout-stripe-card"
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
              )}
              {!cardPaymentUnavailable && !showStripeField && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field id={FIELD_IDS.cardNumber} label="Card number" required error={errors.cardNumber}>
                    <div className="relative">
                      <CreditCard className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-gold-text" aria-hidden />
                      <TextInput
                        id={FIELD_IDS.cardNumber} inputMode="numeric" autoComplete="cc-number"
                        placeholder="4242 4242 4242 4242"
                        value={cardNumber} error={errors.cardNumber}
                        onChange={(e) => {
                          setDeclined(false);
                          const digits = e.target.value.replace(/\D/g, "").slice(0, 16);
                          setCardNumber(digits.replace(/(\d{4})(?=\d)/g, "$1 "));
                        }}
                        className="pl-11 tabular-nums"
                      />
                    </div>
                  </Field>
                </div>
                <Field id={FIELD_IDS.cardExpiry} label="Expiry (MM/YY)" required error={errors.cardExpiry}>
                  <TextInput
                    id={FIELD_IDS.cardExpiry} inputMode="numeric" autoComplete="cc-exp"
                    placeholder="08/27"
                    value={cardExpiry} error={errors.cardExpiry}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                      setCardExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits);
                    }}
                    className="tabular-nums"
                  />
                </Field>
                <Field id={FIELD_IDS.cardCvc} label="Security code (CVC)" required error={errors.cardCvc}>
                  <TextInput
                    id={FIELD_IDS.cardCvc} inputMode="numeric" autoComplete="cc-csc"
                    placeholder="123" maxLength={4}
                    value={cardCvc} error={errors.cardCvc}
                    onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    className="tabular-nums"
                  />
                </Field>
              </div>
              )}
            </>
          )}
        </fieldset>
      </div>

      {/* ------------ Right: summary ------------ */}
      <aside className="rounded-lg border border-line bg-background p-5 shadow-sm sm:p-6 lg:sticky lg:top-24" aria-label="Order summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold">Your order</h2>
          {!configured && <SampleBadge />}
        </div>

        <ul className="mt-4 space-y-4">
          {items.map((item) => (
            <li key={item.dishId} className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-snug">{item.name}</p>
                <p className="text-sm text-ink-muted">
                  {money(
                    configured && quote
                      ? (quote.items.find((q) => q.menuItemId === item.dishId)?.unitPrice ??
                        item.price)
                      : item.price,
                  )}{" "}
                  each
                </p>
                {item.note && <p className="text-sm italic text-ink-muted">“{item.note}”</p>}
                <div className="mt-1.5 flex items-center gap-1">
                  <button type="button" aria-label={`One fewer ${item.name}`}
                    onClick={() => setQty(item.dishId, item.qty - 1)}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line transition-colors hover:border-gold-text">
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <span className="min-w-7 text-center font-semibold" aria-live="polite">{item.qty}</span>
                  <button type="button" aria-label={`One more ${item.name}`} aria-disabled={item.qty >= 20 || undefined}
                    onClick={() => setQty(item.dishId, Math.min(20, item.qty + 1))}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line transition-colors hover:border-gold-text">
                    <Plus className="size-4" aria-hidden />
                  </button>
                  <button type="button" aria-label={`Remove ${item.name} from order`}
                    onClick={() => remove(item.dishId)}
                    className="ml-1 flex min-h-11 min-w-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-error">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </div>
              <span className="shrink-0 font-semibold tabular-nums">
                {configured && quote
                  ? money(
                      quote.items.find((q) => q.menuItemId === item.dishId)?.lineTotal ??
                        round2(item.price * item.qty),
                    )
                  : money(round2(item.price * item.qty))}
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-5 space-y-2 border-t border-line pt-4 text-[15px]">
          {configured && quoteLoading && (
            <p className="text-sm text-ink-muted" aria-live="polite">
              Updating prices from the kitchen…
            </p>
          )}
          {configured && quoteError && (
            <p role="alert" className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-error">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {quoteError}
              <button type="button" onClick={() => setQuoteRetry((n) => n + 1)}
                className="font-semibold text-gold-text underline-offset-4 hover:underline">
                Retry
              </button>
            </p>
          )}
          <SummaryLine label="Subtotal" value={fmt(totals.subtotal)} />
          {totals.promo > 0 && (
            <SummaryLine
              label={configured ? `Promo ${promoCode}` : `Promo ${PROMO_CODE} (−10%)`}
              value={`−${money(totals.promo)}`}
              negative
            />
          )}
          {orderType === "delivery" && (
            <SummaryLine
              label="Delivery"
              value={configured && !quote ? "—" : totals.delivery === 0 ? "Free" : money(totals.delivery)}
              note={
                totals.delivery === 0 && freeDeliveryThreshold !== null
                  ? `Free over ${money(freeDeliveryThreshold)} after promo`
                  : undefined
              }
            />
          )}
          <SummaryLine
            label={
              configured && quote
                ? `Tax (${formatPercent(quote.taxRatePercent, 3)})`
                : `Tax (${formatPercent(RESTAURANT.taxRate * 100, 3)} sample)`
            }
            value={fmt(totals.tax)}
            note="On subtotal after promo"
          />
          {totals.tip > 0 && <SummaryLine label="Tip" value={money(totals.tip)} note="On subtotal, 100% to the team" />}
          {totals.gift > 0 && <SummaryLine label="Gift card" value={`−${money(totals.gift)}`} negative />}
          {totals.points > 0 && (
            <SummaryLine label={`Points (${formatPoints(redeemBlock)})`} value={`−${money(totals.points)}`} negative />
          )}
          <div className="border-t border-line pt-3">
            <SummaryLine label="Total" value={fmt(totals.total)} strong />
          </div>
        </div>

        <Button
          type="submit" size="lg" loading={submitting} className="mt-5 w-full"
          disabled={
            paymentLocked ||
            paymentsLoading ||
            (!pendingPayment &&
              (cardPaymentUnavailable ||
                (configured && (!quote || quoteLoading || quoteError !== null))))
          }
        >
          {pendingPayment
            ? `Pay · ${fmt(totals.total)}`
            : `Place order · ${fmt(totals.total)}`}
        </Button>
        <p className="mt-3 text-center text-sm text-ink-muted">
          Ordering direct means 0% marketplace commission — the kitchen keeps what you pay.
          {!cardPaymentUnavailable && !showStripeField &&
            " Demo checkout: no real charge is made."}
        </p>
        <p className="mt-2 text-center">
          <ButtonLink href="/menu" variant="ghost" size="sm">Add more from the menu</ButtonLink>
        </p>
      </aside>
    </form>
  );
}
