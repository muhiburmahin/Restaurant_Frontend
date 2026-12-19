import { round2 } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import type { OrderType, TipChoice } from "./schemas";

/* Sample commerce rules (labelled in UI). Single source for checkout maths
   so the stacking rule is unit-testable: promo → gift card → points,
   reconciling to the cent (handoff-spec). */
export const DELIVERY_FEE = 4.95;
export const FREE_DELIVERY_OVER = 60;
export const PROMO_CODE = "EMBER10";
export const PROMO_RATE = 0.1;
export const GIFT_BALANCE = 25;
export const POINTS_BALANCE = RESTAURANT.loyaltyPoints; // 717 sample
export const POINTS_TO_REDEEM = 500;
export const POINTS_VALUE = 25;

export interface CheckoutTotalsInput {
  cartSubtotal: number;
  promoApplied: boolean;
  orderType: OrderType;
  /** Percent preset chosen by the guest, "custom", or null = nothing chosen yet. */
  tipChoice: TipChoice;
  customTip: string;
  giftApplied: boolean;
  redeemPoints: boolean;
}

export interface CheckoutTotals {
  subtotal: number;
  promo: number;
  afterPromo: number;
  delivery: number;
  tax: number;
  tip: number;
  gift: number;
  points: number;
  pointsEligible: boolean;
  total: number;
}

export function computeTotals(input: CheckoutTotalsInput): CheckoutTotals {
  const subtotal = round2(input.cartSubtotal);
  const promo = input.promoApplied ? round2(subtotal * PROMO_RATE) : 0;
  const afterPromo = round2(subtotal - promo);
  const delivery =
    input.orderType === "delivery"
      ? afterPromo >= FREE_DELIVERY_OVER
        ? 0
        : DELIVERY_FEE
      : 0;
  const tax = round2(afterPromo * RESTAURANT.taxRate);
  // Tip base is the pre-promo subtotal, disclosed in the UI; nothing
  // pre-selected means no tip until the guest actively chooses one.
  const tip =
    input.tipChoice === "custom"
      ? round2(Math.max(0, Number.parseFloat(input.customTip) || 0))
      : typeof input.tipChoice === "number"
        ? round2(subtotal * (input.tipChoice / 100))
        : 0;
  const dueBeforeCredits = round2(afterPromo + delivery + tax + tip);
  const gift = input.giftApplied ? round2(Math.min(GIFT_BALANCE, dueBeforeCredits)) : 0;
  const pointsEligible = afterPromo >= POINTS_VALUE;
  const points =
    input.redeemPoints && pointsEligible
      ? round2(Math.min(POINTS_VALUE, dueBeforeCredits - gift))
      : 0;
  const total = round2(Math.max(0, dueBeforeCredits - gift - points));
  return { subtotal, promo, afterPromo, delivery, tax, tip, gift, points, pointsEligible, total };
}
