import { z } from "zod";
import {
  nameSchema,
  optionalEmailSchema,
  phoneSchema,
} from "@/lib/validation/schemas";

/**
 * Checkout Zod schema lives in its own module so checkout-form can
 * `await import("./schemas")` inside its submit handler — Zod stays
 * out of the /order initial bundle and loads on first validation
 * instead (same pattern as reservations/schemas.ts). Exact
 * field-level messages are unchanged from the inline schema.
 */
export type OrderType = "pickup" | "delivery";
/** "none", a preset percentage, "custom", or not chosen yet. */
export type TipChoice = "none" | number | "custom" | null;

export function checkoutSchema(opts: {
  orderType: OrderType;
  tipChoice: TipChoice;
  needsCard: boolean;
}) {
  const { orderType, tipChoice, needsCard } = opts;
  return z.object({
    guestName: nameSchema,
    guestPhone: phoneSchema,
    guestEmail: optionalEmailSchema,
    street: orderType === "delivery"
      ? z.string().trim().min(5, "Enter your street address, e.g. 128 Hearth Lane.")
      : z.string().optional(),
    city: orderType === "delivery"
      ? z.string().trim().min(2, "Enter your city.")
      : z.string().optional(),
    zip: orderType === "delivery"
      ? z.string().trim().regex(/^\d{5}$/, "Enter a 5-digit ZIP code, e.g. 10001 — we check the delivery radius from it.")
      : z.string().optional(),
    customTip: tipChoice === "custom"
      ? z.string().trim().refine(
          (v) => v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 500,
          "Enter a tip amount between $0 and $500, e.g. 5.00.",
        )
      : z.string().optional(),
    cardNumber: needsCard
      ? z.string().refine(
          (v) => v.replace(/\D/g, "").length === 16,
          "Enter the 16-digit card number.",
        )
      : z.string().optional(),
    cardExpiry: needsCard
      ? z.string()
          .refine((v) => /^(0[1-9]|1[0-2])\/\d{2}$/.test(v), "Enter the expiry as MM/YY, e.g. 08/27.")
          .refine((v) => {
            const [mm, yy] = v.split("/").map(Number);
            return new Date(2000 + (yy ?? 0), mm ?? 0, 0, 23, 59, 59) >= new Date();
          }, "That expiry date has passed — check the card and try again.")
      : z.string().optional(),
    cardCvc: needsCard
      ? z.string().regex(/^\d{3,4}$/, "Enter the 3-digit security code on the back of the card.")
      : z.string().optional(),
  });
}

/** Form values, inferred from the schema (type-only; zod stays lazy). */
export type CheckoutFormValues = z.infer<ReturnType<typeof checkoutSchema>>;
export type CheckoutField = keyof CheckoutFormValues;
