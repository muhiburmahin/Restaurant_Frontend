import { z } from "zod";

/** Exact, field-level messages — never vague "Invalid input" (design rule). */
export const emailSchema = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .refine((v) => v.includes("@"), "Enter a valid email — missing @, e.g. name@example.com.")
  .refine((v) => /@[^@\s]+\.[^@\s]{2,}$/.test(v), "Enter a valid email — missing domain, e.g. name@example.com.");

export const optionalEmailSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || /@[^@\s]+\.[^@\s]{2,}$/.test(v), "Enter a valid email — missing domain, e.g. name@example.com.")
  .optional();

export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Enter your phone number — we text your confirmation here.")
  .refine((v) => {
    const digits = v.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }, "Enter a valid phone number with country code, e.g. +1 555 010 2211 (7–15 digits).");

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Enter your full name (at least 2 characters).")
  .max(80, "Name is too long — keep it under 80 characters.");

export const guestDetailsSchema = z.object({
  guestName: nameSchema,
  guestPhone: phoneSchema,
  guestEmail: optionalEmailSchema,
});
export type GuestDetails = z.infer<typeof guestDetailsSchema>;

export const newsletterSchema = z.object({
  email: emailSchema,
  consent: z.boolean().refine((v) => v, "Tick the box so we may email you — no spam, unsubscribe anytime."),
});

export const contactSchema = z.object({
  topic: z.string().min(1, "Choose a topic so the right person replies."),
  name: nameSchema,
  email: emailSchema,
  phone: z.string().trim().refine(
    (v) => v === "" || (v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15),
    "Enter a valid phone number with country code (7–15 digits), or leave it blank.",
  ),
  message: z.string().trim().min(10, "Tell us a little more — at least 10 characters."),
  consent: z.boolean().refine((v) => v, "Tick the box so we may reply to you."),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});
export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: z.string().min(8, "Password needs at least 8 characters."),
});

/** Form value types are z.infer of the schemas — never hand-duplicated. */
export type NewsletterValues = z.infer<typeof newsletterSchema>;
export type ContactValues = z.infer<typeof contactSchema>;
export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;

/** Map zod issues to { field: firstMessage } for inline display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
