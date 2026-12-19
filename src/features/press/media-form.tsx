"use client";
import { Send } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextArea, TextInput } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { SuccessCard, focusFirstInvalid, submitEnquiry } from "@/features/public-content/shared";
import { apiErrorMessage, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import type { MediaValues } from "@/features/press/media-schema";

type MediaErrors = Partial<Record<keyof MediaValues, string>>;
/** Backend enquiry DTO (MEDIA_PRESS) — distinct from form values. */
interface MediaPayload {
  type: "MEDIA_PRESS";
  guestName: string; guestEmail: string; companyName: string; message: string;
}

export function MediaForm() {
  const { toast } = useToast();
  const [form, setForm] = useState<MediaValues>({ name: "", email: "", outlet: "", message: "" });
  const [errors, setErrors] = useState<MediaErrors>({});
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Zod schema loads on first submit, keeping the ~53KB zod chunk out
    // of the /press initial bundle (QA batch 36, newsletter pattern).
    const [{ mediaSchema }, { fieldErrors }] = await Promise.all([
      import("@/features/press/media-schema"),
      import("@/lib/validation/schemas"),
    ]);
    const parsed = mediaSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      // Backend enquiry DTO: type MEDIA_PRESS, guest name/email,
      // outlet as companyName. Demo mode returns a sample reference;
      // a configured backend's exact error is toasted, never masked.
      const payload: MediaPayload = {
        type: "MEDIA_PRESS",
        guestName: parsed.data.name,
        guestEmail: parsed.data.email,
        companyName: parsed.data.outlet,
        message: parsed.data.message,
      };
      await submitEnquiry(ENDPOINTS.enquiries, payload, "EO-PRS");
      setSent(true);
      toast("Media enquiry sent — we reply within 2 working days.");
    } catch (error) {
      setErrors(mapFieldErrors(error, {
        guestName: "name", guestEmail: "email", companyName: "outlet",
      }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  const set = (key: keyof MediaValues) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  if (sent) {
    return (
      <SuccessCard title="Enquiry sent"
        line={`Thanks ${form.name.split(" ")[0]} — your note from ${form.outlet} is with us. Expect a reply at ${form.email} within 2 working days.`}>
        <Button variant="secondary" onClick={() => setSent(false)}>Send another enquiry</Button>
      </SuccessCard>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="press-name" label="Your name" required error={errors.name}>
          <TextInput id="press-name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Jordan Lee" />
        </Field>
        <Field id="press-outlet" label="Outlet / publication" required error={errors.outlet}>
          <TextInput id="press-outlet" autoComplete="organization" value={form.outlet} onChange={set("outlet")} error={errors.outlet} placeholder="e.g. City Food Weekly" />
        </Field>
      </div>
      <Field id="press-email" label="Email" required error={errors.email}>
        <TextInput id="press-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} placeholder="name@outlet.example" />
      </Field>
      <Field id="press-message" label="What are you working on?" required error={errors.message}
        hint="Story angle, deadline, and anything you need from us — photos, quotes, a visit.">
        <TextArea id="press-message" value={form.message} onChange={set("message")} error={errors.message}
          placeholder="We're rounding up the city's best wood-fired kitchens…" />
      </Field>
      <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
        <Send className="size-5" aria-hidden /> Send media enquiry
      </Button>
    </form>
  );
}
