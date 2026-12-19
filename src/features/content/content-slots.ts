import { z } from "zod";
import { isRealISODate, todayISO } from "@/lib/format";
import {
  CONTENT_SLOTS_EVENT, CONTENT_SLOTS_STORAGE_KEY,
  type ContentSlotErrors, type ContentSlots,
} from "./content-slots-core";

/**
 * Dashboard-only half of the content slots: zod schemas with exact field
 * errors + validate/write. Public routes import the zod-free core
 * (content-slots-core.ts) so /press, /privacy and /terms initial JS
 * carries no zod chunk (QA batch 36). Core symbols are re-exported here
 * so existing dashboard/test imports keep working unchanged.
 */
export {
  CONTENT_SLOTS_EVENT, CONTENT_SLOTS_STORAGE_KEY, DEFAULT_CONTENT_SLOTS,
  EMPTY_CONTENT_SLOTS, parseContentSlots, parseLegalBody, readContentSlots,
  resolveLegalContent, resolvePressContent, withDefaultContentSlots,
  type AwardItem, type ContentSlotErrors, type ContentSlots,
  type LegalContent, type LegalSectionOut, type PressContent, type PressItem,
  type ResolvedLegal, type ResolvedPress,
} from "./content-slots-core";

/* ---------------- validation (exact field errors) ---------------- */

const optionalEmail = z.string().trim().refine(
  (v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v),
  "Enter a valid media email, e.g. press@example.com, or leave it blank to keep the placeholder.",
);
const optionalPhone = z.string().trim().refine(
  (v) => v === "" || (v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15),
  "Enter a valid media phone number with country code (7–15 digits), or leave it blank.",
);
const isoDate = (label: string) => z.string().trim().refine(
  (v) => v === "" || isRealISODate(v),
  `Enter the ${label} as a real date (YYYY-MM-DD), or leave it blank.`,
);

export const pressItemSchema = z.object({
  id: z.number(),
  outlet: z.string().trim().min(1, "Enter the publication or outlet name exactly as it appeared."),
  headline: z.string().trim().min(8, "Enter the headline exactly as published (at least 8 characters)."),
  quote: z.string().trim().max(400, "Quote is too long — keep the verbatim quote under 400 characters."),
  date: z.string().trim()
    .min(1, "Enter the date the piece was published.")
    .refine(isRealISODate,
      "Enter the publication date as a real date (YYYY-MM-DD).")
    .refine((v) => v <= todayISO(),
      "Publication date is in the future — press items can only be added after they are published."),
  url: z.string().trim().refine(
    (v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+$/.test(v),
    "Enter a full link starting with https://, or leave it blank.",
  ),
  published: z.boolean(),
});

export const awardItemSchema = z.object({
  id: z.number(),
  name: z.string().trim().min(2, "Enter the award name exactly as awarded (at least 2 characters)."),
  body: z.string().trim().min(2, "Enter the awarding body exactly as named (at least 2 characters)."),
  year: z.string().trim().regex(/^\d{4}$/, "Enter the 4-digit year the award was given, e.g. 2026."),
  published: z.boolean(),
});

export const pressContentSchema = z.object({
  intro: z.string().trim().max(600, "Press intro is too long — keep it under 600 characters, or clear it to restore the placeholder."),
  mediaContactName: z.string().trim().max(80, "Media contact name is too long — keep it under 80 characters."),
  mediaContactEmail: optionalEmail,
  mediaContactPhone: optionalPhone,
  factOpened: z.string().trim().max(60, "Opened fact is too long — keep it under 60 characters, e.g. “March 2024”."),
  factSeats: z.string().trim().max(60, "Seats fact is too long — keep it under 60 characters, e.g. “64 seats”."),
  items: z.array(pressItemSchema),
  awards: z.array(awardItemSchema),
});

export const legalContentSchema = z.object({
  body: z.string().max(60_000, "Legal text is too long — keep it under 60,000 characters."),
  lastUpdated: isoDate("last-updated date").refine(
    (v) => v === "" || v <= todayISO(),
    "Last-updated date is in the future — use the date this text was actually published.",
  ),
}).superRefine((v, ctx) => {
  if (v.body.trim() && !v.lastUpdated) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom, path: ["lastUpdated"],
      message: "Set the last-updated date — published legal text must show when it took effect. Or clear the body to restore the placeholder.",
    });
  }
  if (!v.body.trim() && v.lastUpdated) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom, path: ["body"],
      message: "Body is empty but a date is set — paste the final owner/legal-supplied text, or clear the date to keep the placeholder.",
    });
  }
});

const contentSlotsSchema = z.object({
  press: pressContentSchema,
  privacy: legalContentSchema,
  terms: legalContentSchema,
});

/* Compile-time guard: hand types in the core must match the schemas. */
type AssertEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;
const _pressTypesMatch: AssertEqual<z.infer<typeof pressContentSchema>, import("./content-slots-core").PressContent> = true;
const _legalTypesMatch: AssertEqual<z.infer<typeof legalContentSchema>, import("./content-slots-core").LegalContent> = true;
const _slotsTypesMatch: AssertEqual<z.infer<typeof contentSlotsSchema>, ContentSlots> = true;
void _pressTypesMatch; void _legalTypesMatch; void _slotsTypesMatch;

/** Exact field errors keyed by section.field; {} when valid. */
export function validateContentSlots(slots: ContentSlots): ContentSlotErrors {
  const parsed = contentSlotsSchema.safeParse(slots);
  if (parsed.success) return {};
  const errs: ContentSlotErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".");
    if (!errs[key]) errs[key] = issue.message;
  }
  return errs;
}

/** Validate then persist (demo/sample mode). Returns exact field errors. */
export function writeContentSlots(slots: ContentSlots): ContentSlotErrors {
  const parsed = contentSlotsSchema.safeParse(slots);
  if (!parsed.success) return validateContentSlots(slots);
  try {
    localStorage.setItem(CONTENT_SLOTS_STORAGE_KEY, JSON.stringify(parsed.data));
    window.dispatchEvent(new Event(CONTENT_SLOTS_EVENT));
  } catch { /* storage unavailable (private mode) — edits stay in-memory */ }
  return {};
}
