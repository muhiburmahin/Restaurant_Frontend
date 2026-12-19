"use client";
import { ArrowRight, Clock, Send } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { SuccessCard, focusFirstInvalid, submitEnquiry } from "@/features/public-content/shared";
import { apiErrorMessage, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { usePublicRestaurant } from "@/features/public-content/client";
import { contactSchema, fieldErrors } from "@/lib/validation/schemas";
import { formatMinutes, isVenueOpen, zonedClock } from "@/lib/format";
import { cn } from "@/lib/utils";

// Open-now / Today follow the restaurant wall clock (batch 51), not the
// guest's browser zone — a guest abroad saw the wrong day and state.

/** Current time, minute-granular; null during SSR so markup matches. */
function useNow(): Date | null {
  const minute = useSyncExternalStore(
    (onChange) => {
      const t = setInterval(onChange, 60_000);
      return () => clearInterval(t);
    },
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
  return minute === null ? null : new Date(minute * 60_000);
}

export function StatusStrip() {
  const now = useNow();
  const { restaurant, isSample } = usePublicRestaurant();
  const clock = now ? zonedClock(now) : null;
  const today = clock ? restaurant.hours[clock.weekdayIndex] : null;
  const open = clock && today ? isVenueOpen(today.venue, clock.minutes) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-line bg-surface/60 px-5 py-4" role="status">
      <span className="flex items-center gap-2 font-semibold">
        <span aria-hidden className={cn("size-3 rounded-full", open ? "bg-success" : "bg-error")} />
        {open === null ? "Checking today's hours…" : open ? "Open now" : "Closed right now"}
      </span>
      {today && today.venue !== "Closed" && (
        <span className="flex items-center gap-2 text-ink-muted">
          <Clock className="size-4 text-gold-text" aria-hidden />
          Today {today.venue} · kitchen until {today.kitchen.split("–")[1]?.trim() ?? restaurant.kitchenCloseTime}
        </span>
      )}
      {today?.venue === "Closed" && (
        <span className="text-ink-muted">Closed today — the hearth rests. Bookings open online any time.</span>
      )}
      <span className="flex items-center gap-2 text-ink-muted">
        Walk-in wait ≈ <strong className="text-ink">{formatMinutes(restaurant.walkInWaitMinutes)}</strong>
        {isSample && <SampleBadge />}
      </span>
    </div>
  );
}

export function HoursTable() {
  const now = useNow();
  const { restaurant } = usePublicRestaurant();
  const today = now ? zonedClock(now).weekdayIndex : null;
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-left text-[15px]">
        <caption className="sr-only">Opening hours — venue and kitchen, by day</caption>
        <thead>
          <tr className="bg-secondary text-on-dark">
            <th scope="col" className="px-4 py-3 font-semibold">Day</th>
            <th scope="col" className="px-4 py-3 font-semibold">Venue</th>
            <th scope="col" className="px-4 py-3 font-semibold">Kitchen</th>
          </tr>
        </thead>
        <tbody>
          {restaurant.hours.map((h, i) => {
            const isToday = i === today;
            return (
              <tr key={h.day} className={cn("border-t border-line", isToday && "bg-primary/20 font-semibold")}>
                <th scope="row" className="px-4 py-3">
                  {h.day}
                  {isToday && <Badge tone="gold" className="ml-2">Today</Badge>}
                </th>
                <td className="px-4 py-3">{h.venue}</td>
                <td className="px-4 py-3">{h.kitchen}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const TOPICS = [
  "General question",
  "Reservation question",
  "Private dining",
  "Catering",
  "Events",
  "Feedback",
  "Press & media",
  "Other",
] as const;
type Topic = (typeof TOPICS)[number];

const visitContactSchema = contactSchema
  .extend({ replyChannel: z.enum(["email", "phone"]) })
  .superRefine((v, ctx) => {
    if (v.replyChannel === "phone" && v.phone.trim() === "") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom, path: ["phone"],
        message: "You chose a phone reply — enter your phone number so we can call you back.",
      });
    }
  });

type ContactValues = z.infer<typeof visitContactSchema>;
/** Topic is a known option or unset; the lib schema accepts any string. */
type ContactFormValues = Omit<ContactValues, "topic"> & { topic: Topic | "" };
type ContactErrors = Partial<Record<keyof ContactValues, string>>;
type ContactTopic =
  | "RESERVATION_HELP" | "PRIVATE_DINING" | "CATERING"
  | "LOST_AND_FOUND" | "FEEDBACK" | "OTHER";
/** Backend ContactDto — distinct from the form values above. */
interface ContactPayload {
  name: string; email: string; phone?: string;
  topic: ContactTopic; subject: string; message: string;
}

export function ContactForm() {
  const { toast } = useToast();
  const { restaurant } = usePublicRestaurant();
  const [form, setForm] = useState<ContactFormValues>({
    topic: "", name: "", email: "", phone: "", message: "",
    consent: false, replyChannel: "email",
  });
  const [errors, setErrors] = useState<ContactErrors>({});
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const redirect = form.topic === "Private dining"
    ? { href: "/private-dining", label: "private dining enquiry form", line: "Suite prices, a live estimator and date enquiry live there — you'll get a faster, fuller answer." }
    : form.topic === "Catering"
      ? { href: "/catering", label: "catering enquiry form", line: "Packages and a live per-person estimator live there — you'll get a faster, fuller answer." }
      : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = visitContactSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      // Backend ContactDto: topic enum, optional phone; consent and
      // replyChannel are not backend fields (reply preference is
      // noted in the subject so staff see it).
      const d = parsed.data;
      const topicMap: Partial<Record<Topic, ContactTopic>> = {
        "Reservation question": "RESERVATION_HELP",
        "Private dining": "PRIVATE_DINING",
        Catering: "CATERING",
        Feedback: "FEEDBACK",
      };
      const payload: ContactPayload = {
        name: d.name, email: d.email,
        phone: d.phone || undefined,
        topic: (form.topic && topicMap[form.topic]) || "OTHER",
        subject: `${d.topic} — reply by ${d.replyChannel}`,
        message: d.message,
      };
      const ref = await submitEnquiry(ENDPOINTS.contact, payload, "EO-MSG");
      setCode(ref);
      toast(`Message sent — reference ${ref}. We reply within one working day.`);
    } catch (error) {
      setErrors(mapFieldErrors(error));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  const set = (key: "name" | "email" | "phone" | "message") =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  if (code) {
    return (
      <SuccessCard code={code} title="Message sent"
        line={`Thanks ${form.name.split(" ")[0]} — we'll reply by ${form.replyChannel} within one working day. Quote reference ${code} if you call ${restaurant.phone}.`}>
        <Button variant="secondary" onClick={() => setCode(null)}>Send another message</Button>
      </SuccessCard>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5">
      <Field id="visit-topic" label="Topic" required error={errors.topic}>
        <SelectInput id="visit-topic" value={form.topic} error={errors.topic}
          onChange={(e) => setForm((f) => ({
            ...f, topic: TOPICS.find((t) => t === e.target.value) ?? "",
          }))}>
          <option value="">Choose a topic…</option>
          {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
        </SelectInput>
      </Field>
      {redirect && (
        <p role="note" className="rounded-md border border-info/40 bg-info/10 px-4 py-3 text-[15px]">
          For {form.topic.toLowerCase()}, the{" "}
          <Link href={redirect.href} className="inline-flex min-h-6 items-center gap-1 font-semibold text-gold-text underline-offset-4 hover:underline">
            {redirect.label} <ArrowRight className="size-4" aria-hidden />
          </Link>{" "}
          is the quickest route. {redirect.line} You can still message here if you prefer.
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="visit-name" label="Your name" required error={errors.name}>
          <TextInput id="visit-name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Maya Rahman" />
        </Field>
        <Field id="visit-email" label="Email" required error={errors.email}>
          <TextInput id="visit-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} placeholder="name@example.com" />
        </Field>
      </div>
      <Field id="visit-phone" label="Phone" optional={form.replyChannel === "email"} required={form.replyChannel === "phone"} error={errors.phone}>
        <TextInput id="visit-phone" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="+1 555 010 2211" />
      </Field>
      <fieldset>
        <legend className="text-sm font-semibold">Reply by <span aria-hidden className="text-error">*</span></legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["email", "phone"] as const).map((c) => (
            <label key={c} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-line bg-surface/60 px-4 py-2 font-semibold capitalize has-checked:border-secondary has-checked:bg-secondary has-checked:text-on-dark">
              <input type="radio" name="visit-reply" value={c} checked={form.replyChannel === c}
                onChange={() => setForm((f) => ({ ...f, replyChannel: c }))} className="sr-only" />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="visit-message" label="Message" required error={errors.message}
        hint="At least 10 characters — the more detail, the better the answer.">
        <TextArea id="visit-message" value={form.message} onChange={set("message")} error={errors.message}
          placeholder="How can we help?" />
      </Field>
      <div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input id="visit-consent" type="checkbox" checked={form.consent}
            aria-invalid={!!errors.consent}
            aria-describedby={errors.consent ? "visit-consent-error" : undefined}
            onChange={(e) => setForm((f) => ({ ...f, consent: e.target.checked }))}
            className="mt-1 size-5 shrink-0 accent-[#7a5a1e]" />
          <span>I&apos;m happy for Ember &amp; Oak to reply to this message. <span aria-hidden className="text-error">*</span></span>
        </label>
        {errors.consent && <p id="visit-consent-error" role="alert" className="mt-1 text-sm font-medium text-error">{errors.consent}</p>}
      </div>
      <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
        <Send className="size-5" aria-hidden /> Send message
      </Button>
    </form>
  );
}
