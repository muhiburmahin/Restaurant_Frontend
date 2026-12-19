import { apiGet, apiPost, isBackendConfigured } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { centsToDollars, dollarsToCents } from "@/lib/api/mappers";
import type { CheckoutTotals } from "./totals";
import type { OrderType } from "./schemas";

/**
 * Server-priced checkout preview.
 *
 * - POST /api/v1/public/orders/quote (ENDPOINTS.orderQuote)
 *   Request DTO (strict): { type:"PICKUP"|"DELIVERY",
 *   items:[{menuItemId,quantity,variantId?,modifierOptionIds?,note?}],
 *   promoCode?, giftCardCode?, userId?, pointsToRedeem?, tipCents?,
 *   locationSlug?, scheduledFor? }. Optional Bearer links the quote to
 *   the signed-in account; pointsToRedeem without a valid session is a
 *   401 from the backend ("Sign in to redeem loyalty points…").
 *   Response data: { type, currency, items:[{menuItemId,name,quantity,
 *   unitPriceCents,lineTotalCents,modifiers}], subtotalCents,
 *   discountCents, promoApplied, freeDeliveryApplied,
 *   taxRateMilliPercent, taxCents, deliveryFeeCents, tipCents,
 *   giftCardAppliedCents, pointsRedeemed, pointsValueCents, totalCents,
 *   commissionableBaseCents, promo:{code,type,discountCents}|null,
 *   giftCard:{codeLast4,balanceCents,appliedCents,
 *   remainingBalanceCents}|null, loyalty:{pointsBalance,
 *   pointsRedeemed,pointsValueCents,pointsRemaining,redeemPoints,
 *   redeemValueCents}|null, pointsEarnedOnCompletion,
 *   delivery:{feeCents,minimumCents,freeDeliveryThresholdCents,
 *   etaMinutes}, promoNotApplied?, stackingOrder }.
 *   Invalid promo/gift codes throw with field promoCode/giftCardCode.
 * - POST /api/v1/public/promotions/validate
 *   { code, subtotalCents, deliveryFeeCents?, orderType? } ->
 *   { valid, code, type, discountCents, deliveryDiscountCents,
 *   subtotalCents, subtotalAfterDiscountCents, message }.
 *   Invalid codes throw 404/400 with the exact reason. (Path is local:
 *   the shared endpoints table has no entry yet — see contract doc.)
 * - GET /api/v1/account/loyalty (Bearer) -> { pointsBalance,
 *   lifetimePoints, tier, nextTier, rules:{earnPointsPerDollar,
 *   redeemPoints,redeemValueCents,welcomePoints,birthdayPoints},
 *   redeemableValueCents, … } for the real balance/rules display.
 * - POST /api/v1/account/loyalty/redeem-quote (Bearer) { points } ->
 *   { points, valueCents, balanceAfter, note }; 409 when the balance
 *   cannot cover the points. Does not spend points.
 *
 * Demo mode never calls these: checkout keeps its labelled sample
 * maths (totals.ts). With a backend configured, every failure throws
 * ApiError with the backend's exact message — client totals are never
 * presented as server truth.
 */

export const PROMOTIONS_VALIDATE_PATH = "/api/v1/public/promotions/validate";
export const ACCOUNT_LOYALTY_PATH = "/api/v1/account/loyalty";
export const LOYALTY_REDEEM_QUOTE_PATH = "/api/v1/account/loyalty/redeem-quote";

export interface QuoteRequestInput {
  orderType: OrderType;
  items: Array<{ dishId: string; qty: number; note?: string }>;
  promoCode?: string;
  giftCardCode?: string;
  /** Signed-in account id; only sent together with pointsToRedeem. */
  userId?: string;
  pointsToRedeem?: number;
  tipDollars: number;
}

/** Strict backend quote DTO (distinct from the form-side input above). */
export interface QuoteRequestPayload {
  type: "PICKUP" | "DELIVERY";
  items: Array<{ menuItemId: string; quantity: number; note?: string }>;
  promoCode?: string;
  giftCardCode?: string;
  userId?: string;
  pointsToRedeem?: number;
  tipCents: number;
}

/** Build the strict quote DTO; blank optionals are omitted, never "". */
export function buildQuoteRequest(input: QuoteRequestInput): QuoteRequestPayload {
  const promoCode = input.promoCode?.trim();
  const giftCardCode = input.giftCardCode?.trim();
  return {
    type: input.orderType === "delivery" ? "DELIVERY" : "PICKUP",
    items: input.items.map((i) => ({
      menuItemId: i.dishId,
      quantity: i.qty,
      ...(i.note ? { note: i.note } : {}),
    })),
    ...(promoCode ? { promoCode } : {}),
    ...(giftCardCode ? { giftCardCode } : {}),
    ...(input.pointsToRedeem && input.pointsToRedeem > 0
      ? {
          pointsToRedeem: input.pointsToRedeem,
          ...(input.userId ? { userId: input.userId } : {}),
        }
      : {}),
    tipCents: dollarsToCents(Math.max(0, input.tipDollars)),
  };
}

export interface OrderQuote {
  items: Array<{
    menuItemId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  /** Dollars, converted from the server's integer cents. */
  subtotal: number;
  subtotalCents: number;
  promoDiscount: number;
  tax: number;
  /** e.g. 8.875 for taxRateMilliPercent 8875. */
  taxRatePercent: number;
  deliveryFee: number;
  tip: number;
  giftApplied: number;
  pointsValue: number;
  total: number;
  totalCents: number;
  pointsEarnedOnCompletion: number;
  promo: { code: string; type: string; discount: number } | null;
  /** Server note when a valid promo gave no benefit and was not used. */
  promoNotApplied: string | null;
  giftCard: {
    codeLast4: string;
    balance: number;
    applied: number;
    remainingBalance: number;
  } | null;
  loyalty: {
    pointsBalance: number;
    pointsRedeemed: number;
    pointsValue: number;
    pointsRemaining: number;
    redeemPoints: number;
    redeemValue: number;
  } | null;
  delivery: {
    fee: number;
    minimum: number;
    freeDeliveryThreshold: number | null;
    etaMinutes: number | null;
  };
}

/** Untrusted JSON -> string-keyed record ({} for anything else). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function rec(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}
function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function mapQuote(raw: unknown): OrderQuote {
  const data = rec(raw);
  const promo = data.promo ? rec(data.promo) : null;
  const gift = data.giftCard ? rec(data.giftCard) : null;
  const loyalty = data.loyalty ? rec(data.loyalty) : null;
  const delivery = rec(data.delivery);
  return {
    items: (Array.isArray(data.items) ? data.items : []).map((i) => {
      const item = rec(i);
      return {
        menuItemId: str(item.menuItemId),
        name: str(item.name),
        quantity: num(item.quantity),
        unitPrice: centsToDollars(item.unitPriceCents),
        lineTotal: centsToDollars(item.lineTotalCents),
      };
    }),
    subtotal: centsToDollars(data.subtotalCents),
    subtotalCents: num(data.subtotalCents),
    promoDiscount: centsToDollars(data.discountCents),
    tax: centsToDollars(data.taxCents),
    taxRatePercent: num(data.taxRateMilliPercent) / 1000,
    deliveryFee: centsToDollars(data.deliveryFeeCents),
    tip: centsToDollars(data.tipCents),
    giftApplied: centsToDollars(data.giftCardAppliedCents),
    pointsValue: centsToDollars(data.pointsValueCents),
    total: centsToDollars(data.totalCents),
    totalCents: num(data.totalCents),
    pointsEarnedOnCompletion: num(data.pointsEarnedOnCompletion),
    promo: promo
      ? {
          code: str(promo.code),
          type: str(promo.type),
          discount: centsToDollars(promo.discountCents),
        }
      : null,
    promoNotApplied:
      typeof data.promoNotApplied === "string" ? data.promoNotApplied : null,
    giftCard: gift
      ? {
          codeLast4: str(gift.codeLast4),
          balance: centsToDollars(gift.balanceCents),
          applied: centsToDollars(gift.appliedCents),
          remainingBalance: centsToDollars(gift.remainingBalanceCents),
        }
      : null,
    loyalty: loyalty
      ? {
          pointsBalance: num(loyalty.pointsBalance),
          pointsRedeemed: num(loyalty.pointsRedeemed),
          pointsValue: centsToDollars(loyalty.pointsValueCents),
          pointsRemaining: num(loyalty.pointsRemaining),
          redeemPoints: num(loyalty.redeemPoints),
          redeemValue: centsToDollars(loyalty.redeemValueCents),
        }
      : null,
    delivery: {
      fee: centsToDollars(delivery.feeCents),
      minimum: centsToDollars(delivery.minimumCents),
      freeDeliveryThreshold:
        typeof delivery.freeDeliveryThresholdCents === "number"
          ? centsToDollars(delivery.freeDeliveryThresholdCents)
          : null,
      etaMinutes:
        typeof delivery.etaMinutes === "number" ? delivery.etaMinutes : null,
    },
  };
}

/**
 * Adapt a server quote to the summary's totals shape. `pointsEligible`
 * is decided by the caller from the real loyalty balance (the quote
 * only carries loyalty data while redeeming).
 */
export function quoteToTotals(quote: OrderQuote, pointsEligible: boolean): CheckoutTotals {
  return {
    subtotal: quote.subtotal,
    promo: quote.promoDiscount,
    afterPromo: Math.round((quote.subtotal - quote.promoDiscount) * 100) / 100,
    delivery: quote.deliveryFee,
    tax: quote.tax,
    tip: quote.tip,
    gift: quote.giftApplied,
    points: quote.pointsValue,
    pointsEligible,
    total: quote.total,
  };
}

/**
 * Fetch the server quote. Null in demo mode; throws ApiError (exact
 * backend message, fieldErrors for promoCode/giftCardCode/…) when a
 * backend is configured and pricing fails.
 */
export async function fetchQuote(input: QuoteRequestInput): Promise<OrderQuote | null> {
  if (!isBackendConfigured()) return null;
  const { data, isSample } = await apiPost<unknown>(
    ENDPOINTS.orderQuote,
    buildQuoteRequest(input),
    null,
  );
  if (isSample) return null;
  return mapQuote(data);
}

export interface PromoValidation {
  code: string;
  type: string;
  discount: number;
  deliveryDiscount: number;
  message: string;
}

export function mapPromoValidation(raw: unknown): PromoValidation {
  const data = rec(raw);
  return {
    code: str(data.code),
    type: str(data.type),
    discount: centsToDollars(data.discountCents),
    deliveryDiscount: centsToDollars(data.deliveryDiscountCents),
    message: str(data.message),
  };
}

/** Validate a promo against the current (server) subtotal; throws exact errors. */
export async function validatePromo(input: {
  code: string;
  subtotalCents: number;
  deliveryFeeCents?: number;
  orderType: OrderType;
}): Promise<PromoValidation | null> {
  if (!isBackendConfigured()) return null;
  interface PromoValidatePayload {
    code: string;
    subtotalCents: number;
    deliveryFeeCents?: number;
    orderType: "PICKUP" | "DELIVERY";
  }
  const payload: PromoValidatePayload = {
    code: input.code.trim(),
    subtotalCents: Math.max(0, Math.trunc(input.subtotalCents)),
    ...(input.deliveryFeeCents !== undefined
      ? { deliveryFeeCents: Math.max(0, Math.trunc(input.deliveryFeeCents)) }
      : {}),
    orderType: input.orderType === "delivery" ? "DELIVERY" : "PICKUP",
  };
  const { data, isSample } = await apiPost<unknown>(
    PROMOTIONS_VALIDATE_PATH,
    payload,
    null,
  );
  if (isSample) return null;
  return mapPromoValidation(data);
}

export interface LoyaltyAccount {
  pointsBalance: number;
  redeemPoints: number;
  redeemValue: number;
  earnPointsPerDollar: number;
}

export function mapLoyaltyAccount(raw: unknown): LoyaltyAccount {
  const data = rec(raw);
  const rules = rec(data.rules);
  return {
    pointsBalance: num(data.pointsBalance),
    redeemPoints: num(rules.redeemPoints),
    redeemValue: centsToDollars(rules.redeemValueCents),
    earnPointsPerDollar: num(rules.earnPointsPerDollar),
  };
}

/** Real loyalty balance/rules for the signed-in account (Bearer). */
export async function fetchLoyaltyAccount(): Promise<LoyaltyAccount | null> {
  if (!isBackendConfigured()) return null;
  const { data, isSample } = await apiGet<unknown>(ACCOUNT_LOYALTY_PATH, null, {
    auth: true,
  });
  if (isSample) return null;
  return mapLoyaltyAccount(data);
}

export interface RedeemQuote {
  points: number;
  value: number;
  balanceAfter: number;
  note: string;
}

export function mapRedeemQuote(raw: unknown): RedeemQuote {
  const data = rec(raw);
  return {
    points: num(data.points),
    value: centsToDollars(data.valueCents),
    balanceAfter: num(data.balanceAfter),
    note: str(data.note),
  };
}

/**
 * Quote redeeming `points` for the signed-in account (does not spend).
 * Throws the backend's exact 409 when the balance cannot cover it.
 */
export async function fetchRedeemQuote(points: number): Promise<RedeemQuote | null> {
  if (!isBackendConfigured()) return null;
  const payload: { points: number } = { points };
  const { data, isSample } = await apiPost<unknown>(
    LOYALTY_REDEEM_QUOTE_PATH,
    payload,
    null,
    { auth: true },
  );
  if (isSample) return null;
  return mapRedeemQuote(data);
}
