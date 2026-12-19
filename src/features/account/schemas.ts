import { z } from "zod";
import { phoneSchema } from "@/lib/validation/schemas";

/**
 * Account profile / change-password / guest order-tracking schemas,
 * kept in their own module so the account page and /track form can
 * `await import("./schemas")` inside submit handlers — Zod stays out
 * of the initial route JS (same pattern as reservations/gift-cards).
 * Rules mirror the backend (apps/api auth.validation.ts /
 * orders.validation.ts): firstName 1–80, lastName ≤80, phone 7–15
 * digits (optional leading +), new password 8–128 with a letter and
 * a number and different from the current one. The backend re-checks
 * and its field errors are shown verbatim if anything slips past.
 */

export const profileSchema = z.object({
  firstName: z.string().trim()
    .min(1, "Enter your first name.")
    .max(80, "First name is too long — keep it under 80 characters."),
  lastName: z.string().trim()
    .max(80, "Last name is too long — keep it under 80 characters."),
  phone: z.string().trim().refine(
    (v) => v === "" || /^\+?[0-9]{7,15}$/.test(v.replace(/[\s()-]/g, "")),
    "Enter a valid phone number with country code, e.g. +12125550123 (7–15 digits), or leave it blank.",
  ),
});
export type ProfileInput = z.infer<typeof profileSchema>;

const newPasswordSchema = z.string()
  .min(1, "Enter a new password.")
  .min(8, "New password must be at least 8 characters.")
  .max(128, "New password must be at most 128 characters.")
  .refine((v) => /[a-zA-Z]/.test(v), "New password must contain a letter.")
  .refine((v) => /[0-9]/.test(v), "New password must contain a number.");

export const changePasswordSchema = z.object({
  currentPassword: z.string()
    .min(1, "Enter your current password.")
    .max(128, "Current password must be at most 128 characters."),
  newPassword: newPasswordSchema,
  confirmPassword: z.string().min(1, "Re-enter the new password to confirm it."),
}).refine((v) => v.confirmPassword === v.newPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match — re-enter the same password in both fields.",
}).refine((v) => v.newPassword !== v.currentPassword, {
  path: ["newPassword"],
  message: "New password must be different from your current password.",
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const trackOrderSchema = z.object({
  code: z.string().trim().toUpperCase()
    .min(1, "Enter the order code from your confirmation, e.g. EO-ORD-1001-X7K2.")
    .max(128, "That order code is too long — check it and try again."),
  phone: phoneSchema,
});
export type TrackOrderInput = z.infer<typeof trackOrderSchema>;

export const reservationLookupSchema = z.object({
  code: z.string().trim().toUpperCase()
    .min(1, "Enter the reservation code from your confirmation, e.g. EO-RES-1001-X7K2.")
    .max(128, "That reservation code is too long — check it and try again."),
  phone: phoneSchema,
});
export type ReservationLookupInput = z.infer<typeof reservationLookupSchema>;

/** Waitlist code = entry id from join; case-sensitive, never uppercased. */
export const waitlistLookupSchema = z.object({
  code: z.string().trim()
    .min(1, "Enter the waitlist entry code from when you joined the list.")
    .max(128, "That waitlist code is too long — check it and try again."),
  phone: phoneSchema,
});
export type WaitlistLookupInput = z.infer<typeof waitlistLookupSchema>;
