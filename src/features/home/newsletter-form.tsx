"use client";
import { CircleCheck, Mail } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { SampleBadge } from "@/components/ui/misc";
import { FocusOnMount } from "@/components/ui/focus-on-mount";
import { apiErrorMessage, apiPost, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils";
import type * as z from "zod";
import type { newsletterSchema } from "@/lib/validation/schemas";

type NewsletterValues = z.infer<typeof newsletterSchema>;
type NewsletterErrors = Partial<Record<keyof NewsletterValues, string>>;
/** Backend NewsletterDto — distinct from the form values. */
interface NewsletterPayload { email: string; consent: true; source: "website" }
interface NewsletterResponse {
  subscribed?: boolean; alreadySubscribed?: boolean;
  pendingConfirmation?: boolean; message?: string;
}

/** Newsletter signup with exact zod errors and a success state. Dark-band friendly. */
export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<NewsletterErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{
    email: string; isSample: boolean;
    pendingConfirmation: boolean; alreadySubscribed: boolean;
  } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    // Zod schemas load on first submit, keeping the ~55KB zod chunk out of
    // the homepage initial bundle (this form is below the fold).
    const { fieldErrors, newsletterSchema } = await import("@/lib/validation/schemas");
    const parsed = newsletterSchema.safeParse({ email, consent });
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      document.getElementById(errs.email ? "newsletter-email" : "newsletter-consent")?.focus();
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      // Backend NewsletterDto requires consent; double opt-in —
      // subscribed only after the emailed confirmation link.
      const payload: NewsletterPayload = {
        email: parsed.data.email, consent: true, source: "website",
      };
      const { data, isSample } = await apiPost<NewsletterResponse>(
        ENDPOINTS.newsletter,
        payload,
        { pendingConfirmation: true },
      );
      setDone({
        email: parsed.data.email,
        isSample,
        pendingConfirmation: data?.pendingConfirmation === true,
        alreadySubscribed: data?.alreadySubscribed === true,
      });
    } catch (error) {
      const mapped = mapFieldErrors(error);
      setErrors(Object.keys(mapped).length ? mapped : { email: apiErrorMessage(error) });
      document.getElementById("newsletter-email")?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <FocusOnMount role="status" className="rounded-lg border border-line-dark bg-secondary-soft p-6">
        <p className="flex items-start gap-2.5 text-on-dark">
          <CircleCheck className="mt-0.5 size-6 shrink-0 text-gold-text" aria-hidden />
          <span>
            <strong className="font-display text-xl">
              {done.isSample
                ? "You're on the list."
                : done.alreadySubscribed
                  ? "You're already on the list."
                  : "Almost there — check your inbox to confirm."}
            </strong>
            <br />
            <span className="text-on-dark/80">
              {done.isSample
                ? `Demo signup only — nothing was sent to ${done.email}.`
                : done.alreadySubscribed
                  ? `${done.email} is already confirmed, so no new email was sent. Unsubscribe anytime.`
                  : `We sent a confirmation link to ${done.email}. You're subscribed only after you tap it — check spam if it doesn't arrive in a few minutes.`}
            </span>
          </span>
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => { setDone(null); setEmail(""); setConsent(false); }}
            className="inline-flex min-h-11 items-center rounded-full border-[1.5px] border-on-dark/70 px-5 py-2 text-[15px] font-semibold text-on-dark transition-colors hover:bg-on-dark hover:text-secondary"
          >
            Subscribe another email
          </button>
          {done.isSample && <SampleBadge />}
        </div>
      </FocusOnMount>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="[&_label]:text-on-dark">
        <Field id="newsletter-email" label="Email address" required error={errors.email}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-gold-text" aria-hidden />
            <TextInput
              id="newsletter-email"
              type="email"
              autoComplete="email"
              enterKeyHint="send"
              placeholder="name@example.com"
              value={email}
              error={errors.email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-11"
            />
          </div>
        </Field>
      </div>

      <div>
        <label htmlFor="newsletter-consent" className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] text-on-dark/85">
          <input
            id="newsletter-consent"
            type="checkbox"
            checked={consent}
            aria-invalid={!!errors.consent}
            aria-describedby={errors.consent ? "newsletter-consent-error" : undefined}
            onChange={(e) => setConsent(e.target.checked)}
            className={cn(
              "mt-0.5 size-5 shrink-0 cursor-pointer accent-[#c9a24b]",
              errors.consent && "outline outline-2 outline-error-on-dark",
            )}
          />
          <span>
            Yes, email me menu changes, tasting dates and neighbourhood nights. No spam — unsubscribe anytime.
          </span>
        </label>
        {errors.consent && (
          <p id="newsletter-consent-error" role="alert" className="mt-1 text-sm font-medium text-error-on-dark">
            {errors.consent}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto">
        Join the list
      </Button>
    </form>
  );
}
