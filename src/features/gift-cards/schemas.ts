import { z } from "zod";
import { emailSchema, nameSchema } from "@/lib/validation/schemas";
import { isRealISODate, zonedWallTimeToDate } from "@/lib/format";
import { cardSchema } from "@/features/reservations/schemas";

/**
 * Gift-card Zod schemas live in their own module so the wizard, balance
 * check and corporate form can `await import("./schemas")` inside their
 * submit handlers — Zod stays out of the /gift-cards initial bundle and
 * loads on first validation instead. Exact field-level messages are
 * unchanged from the inline schemas.
 */

export type GiftDelivery = "email-now" | "schedule" | "print";

/** Wizard step 1: amount + design. */
export const amountSchema = z.object({
  amount: z
    .number({ invalid_type_error: "Choose an amount or enter a custom amount between $10 and $1,000." })
    .min(10, "Gift cards start at $10 — enter $10 or more.")
    .max(1000, "The most one card can hold is $1,000 — split larger gifts across cards."),
  designId: z.string().min(1, "Choose a card design."),
});

/** Wizard step 2: recipient + delivery (rules depend on delivery mode). */
export function recipientSchema(delivery: GiftDelivery) {
  return z
    .object({
      recipientName: nameSchema,
      recipientEmail: delivery === "print" ? z.string().optional() : emailSchema,
      recipientEmailConfirm: z.string().optional(),
      senderName: nameSchema,
      message: z.string().max(200, "Keep the message to 200 characters or fewer."),
      deliveryDate: z.string().optional(),
      deliveryTime: z.string().optional(),
    })
    .superRefine((v, ctx) => {
      if (delivery !== "print" && v.recipientEmailConfirm?.trim().toLowerCase() !== v.recipientEmail?.trim().toLowerCase()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["recipientEmailConfirm"],
          message: "Recipient emails do not match — check both fields and try again.",
        });
      }
      if (delivery === "schedule") {
        if (!v.deliveryDate) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryDate"], message: "Choose the date we should send the card." });
        } else if (!isRealISODate(v.deliveryDate)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryDate"], message: "Enter a real send date (YYYY-MM-DD)." });
        } else if (!v.deliveryTime) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryTime"], message: "Choose the time we should send the card." });
        } else if (zonedWallTimeToDate(v.deliveryDate, v.deliveryTime).getTime() <= Date.now()) {
          // The hint promises restaurant local time, so the future check
          // (and scheduledAt below) converts in the restaurant zone, not
          // the guest's browser zone.
          ctx.addIssue({
            code: z.ZodIssueCode.custom, path: ["deliveryDate"],
            message: "That send time has passed — pick a future date and time, or choose Email now.",
          });
        }
      }
    });
}

/** Wizard step 3: buyer email, quantity and demo card fields. */
export const giftSubmitSchema = z.object({
  buyerEmail: emailSchema,
  quantity: z.number().int().min(1, "Buy at least 1 card.").max(20, "For more than 20 cards, use the corporate enquiry below."),
  ...cardSchema.shape,
});

/** Balance check code. */
export const balanceSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter the gift card code, e.g. EO-GIFT-7301.")
    .refine(
      (v) => /^EO-GIFT-\d{4}$/i.test(v),
      "Enter the code exactly as printed, e.g. EO-GIFT-7301.",
    ),
});

/** Corporate enquiry. */
export const corporateSchema = z.object({
  corpName: nameSchema,
  corpEmail: emailSchema,
  company: z.string().trim().min(2, "Enter your company name so we can prepare the quote."),
  guests: z
    .number({ invalid_type_error: "Enter how many people the cards are for." })
    .int("Enter a whole number of people.")
    .min(1, "Enter how many people the cards are for (at least 1).")
    .max(5000, "For more than 5,000 cards, call us and we will plan it with you."),
});

/** Wizard step 3 when Stripe Elements collects the card (no demo fields). */
export const giftSubmitNoCardSchema = z.object({
  buyerEmail: emailSchema,
  quantity: z.number().int().min(1, "Buy at least 1 card.").max(20, "For more than 20 cards, use the corporate enquiry below."),
});

/** Form values, inferred from the schemas (type-only; zod stays lazy). */
export type AmountValues = z.infer<typeof amountSchema>;
export type RecipientValues = z.infer<ReturnType<typeof recipientSchema>>;
export type GiftSubmitValues = z.infer<typeof giftSubmitSchema>;
export type GiftSubmitNoCardValues = z.infer<typeof giftSubmitNoCardSchema>;
export type BalanceValues = z.infer<typeof balanceSchema>;
export type CorporateValues = z.infer<typeof corporateSchema>;
