import { z } from "zod";
import { emailSchema, nameSchema } from "@/lib/validation/schemas";

/**
 * Press media-enquiry schema, kept in its own module so media-form.tsx
 * can dynamic-import it on first submit — the ~53KB zod chunk stays out
 * of the /press initial JS (QA batch 36, newsletter-form pattern).
 */
export const mediaSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  outlet: z.string().trim().min(2, "Tell us your outlet or publication (at least 2 characters).")
    .max(120, "Keep the outlet name under 120 characters."),
  message: z.string().trim()
    .min(10, "Tell us what you're working on — at least 10 characters.")
    .max(1000, "Keep your message under 1,000 characters."),
});

export type MediaValues = z.infer<typeof mediaSchema>;
