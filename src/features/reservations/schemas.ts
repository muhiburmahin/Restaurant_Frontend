import { z } from "zod";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { countLabel, restaurantTodayISO } from "@/lib/format";
import {
  nameSchema,
  optionalEmailSchema,
  phoneSchema,
} from "@/lib/validation/schemas";
import { isMonday } from "./booking";

/**
 * Reservation/waitlist Zod schemas live in their own module so the
 * wizard and waitlist form can `await import("./schemas")` inside
 * their submit handlers — Zod stays out of the /reservations and
 * /waitlist initial bundles and loads on first validation instead.
 * Exact field-level messages are unchanged from the inline schemas.
 */

/**
 * Step-1 schema; limits come from the live availability policy when a
 * backend is configured, else the labelled sample constants.
 */
export function step1Schema(
  maxOnlinePartySize: number = RESTAURANT.maxOnlinePartySize,
  bookingWindowDays: number = RESTAURANT.bookingWindowDays,
) {
  return z.object({
    area: z.string().min(1, "Choose where you would like to sit."),
    guests: z
      .number()
      .int()
      .min(1, "A table needs at least 1 guest.")
      .max(
        maxOnlinePartySize,
        `Online booking seats up to ${maxOnlinePartySize} — for larger parties, please use Private Dining so we can seat you properly.`,
      ),
    date: z
      .string()
      .min(1, "Choose a date.")
      .refine((v) => v >= restaurantTodayISO(), "That date has passed — pick today or later.")
      .refine(
        (v) => v <= restaurantTodayISO(bookingWindowDays),
        `Bookings open ${countLabel(bookingWindowDays, "day")} ahead — pick a date within the next ${countLabel(bookingWindowDays, "day")}.`,
      )
      .refine((v) => !isMonday(v), "We are closed Mondays — pick Tuesday to Sunday."),
  });
}

/** Demo card fields (deposit pre-authorisation / gift-card payment). */
export const cardSchema = z.object({
  cardNumber: z
    .string()
    .refine((v) => v.replace(/\D/g, "").length === 16, "Enter the 16-digit card number."),
  cardExpiry: z
    .string()
    .trim()
    .refine((v) => /^(0[1-9]|1[0-2])\/\d{2}$/.test(v), "Enter the expiry as MM/YY, e.g. 08/28.")
    .refine((v) => {
      const [mm, yy] = v.split("/").map(Number);
      if (!mm || yy === undefined) return false;
      const endOfMonth = new Date(2000 + yy, mm, 0, 23, 59, 59);
      return endOfMonth.getTime() >= Date.now();
    }, "That expiry date has passed — use a card that is still valid."),
  cardCvc: z
    .string()
    .trim()
    .refine((v) => /^\d{3,4}$/.test(v), "Enter the 3-digit security code from the back of the card."),
});

const guestSubmitSchema = z.object({
  guestName: nameSchema,
  guestPhone: phoneSchema,
  guestEmail: optionalEmailSchema,
  policyAccept: z.boolean().refine(
    (v) => v,
    "Please tick to accept the booking policy so we can hold your table.",
  ),
});

/** Step-3 guest details, plus card fields when a deposit applies. */
export function reservationSubmitSchema(needsDeposit: boolean) {
  return needsDeposit
    ? guestSubmitSchema.extend(cardSchema.shape)
    : guestSubmitSchema;
}

export const waitlistSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  partySize: z.number().int().min(1, "A party needs at least 1 guest.").max(12, "For more than 12, call us and we will plan it with you."),
  smsConsent: z.boolean().refine(
    (v) => v,
    "Tick the box so we can text you when your table is ready.",
  ),
});

/** Form values, inferred from the schemas (type-only; zod stays lazy). */
export type Step1Values = z.infer<ReturnType<typeof step1Schema>>;
export type CardValues = z.infer<typeof cardSchema>;
export type ReservationGuestValues = z.infer<typeof guestSubmitSchema>;
/** Card fields are present in the form state, required only with a deposit. */
export type ReservationSubmitValues =
  ReservationGuestValues & Partial<CardValues>;
export type WaitlistValues = z.infer<typeof waitlistSchema>;
