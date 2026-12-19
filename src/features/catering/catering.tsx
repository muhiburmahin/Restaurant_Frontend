"use client";
import { Check, Send, Truck, Users } from "lucide-react";
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Card, SampleBadge, SectionHeading } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { Stepper, SuccessCard, SummaryRow, focusFirstInvalid, submitEnquiry } from "@/features/public-content/shared";
import { apiErrorMessage, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { money, moneyExact, restaurantTodayISO } from "@/lib/format";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";

const PACKAGES = [
  { id: "lunch", name: "Hearth Lunch", perPerson: 28, line: "Flatbreads, salads and a hot main — office-friendly, ready to serve." },
  { id: "family", name: "Family Style", perPerson: 42, line: "Sharing platters from the hearth, sides, bread and dessert." },
  { id: "full", name: "Full Service", perPerson: 65, line: "Our team cooks and serves on site — the restaurant, at your place." },
] as const;
type PackageId = (typeof PACKAGES)[number]["id"];

const DELIVERY_FEE = 45;
const SETUP_FEE = 180;

const enquirySchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  date: z.string().min(1, "Choose your event date.").refine(
    (v) => v >= restaurantTodayISO(), "That date has passed — choose a future date for your event."),
  guests: z.number().int().min(10, "Catering starts at 10 guests — for smaller groups, private dining fits better.")
    .max(500, "For more than 500 guests, call us and we'll plan it together."),
  package: z.string().min(1, "Choose a catering package."),
  message: z.string().trim().max(1000, "Keep your message under 1,000 characters."),
});

type EnquiryValues = z.infer<typeof enquirySchema>;
type EnquiryFormValues = Omit<EnquiryValues, "guests" | "package">;
type EnquiryErrors = Partial<Record<keyof EnquiryValues, string>>;
/** Backend CreateEnquiryDto (CATERING) — distinct from form values. */
interface CateringPayload {
  type: "CATERING";
  guestName: string; guestEmail: string; guestPhone: string;
  eventDate: string; guests: number; message: string;
}

export function Catering() {
  const { toast } = useToast();
  const [packageId, setPackageId] = useState<PackageId>(PACKAGES[1].id);
  const [guests, setGuests] = useState(40);
  const [delivery, setDelivery] = useState(true);
  const [setup, setSetup] = useState(false);
  const [form, setForm] = useState<EnquiryFormValues>({ name: "", email: "", phone: "", date: "", message: "" });
  const [errors, setErrors] = useState<EnquiryErrors>({});
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const pkg = PACKAGES.find((p) => p.id === packageId) ?? PACKAGES[0];
  const estimate = useMemo(() => {
    const food = pkg.perPerson * guests;
    const extras = (delivery ? DELIVERY_FEE : 0) + (setup ? SETUP_FEE : 0);
    return { food, extras, total: food + extras, perPersonAllIn: (food + extras) / guests };
  }, [pkg, guests, delivery, setup]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = enquirySchema.safeParse({ ...form, guests, package: packageId });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      // Backend CreateEnquiryDto (type CATERING). Package id here is
      // a sample id, not a backend cateringPackageId — it travels
      // in the message with delivery/setup choices.
      const d = parsed.data;
      const payload: CateringPayload = {
        type: "CATERING",
        guestName: d.name, guestEmail: d.email, guestPhone: d.phone,
        eventDate: d.date, guests,
        message: [
          d.message,
          `Package: ${pkg.name}.`,
          delivery ? "Delivery requested." : "Pickup.",
          setup ? "Setup requested." : "",
          `Estimate shown: ${moneyExact(estimate.total)}.`,
        ].filter(Boolean).join(" "),
      };
      const ref = await submitEnquiry(ENDPOINTS.enquiries, payload, "EO-CAT");
      setCode(ref);
      toast(`Catering enquiry sent — reference ${ref}. We reply within 4 working hours.`);
    } catch (error) {
      setErrors(mapFieldErrors(error, {
        guestName: "name", guestEmail: "email", guestPhone: "phone", eventDate: "date",
      }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  const set = (key: keyof EnquiryFormValues) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <section className="container-x py-14 sm:py-20">
        <div className="flex flex-col items-start gap-3">
          <SectionHeading eyebrow="Packages" title="Hearth food, anywhere"
            line="Per-person pricing, dietary versions of every dish with 48 hours' notice." />
          <SampleBadge />
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {PACKAGES.map((p) => (
            <Card key={p.id} className={packageId === p.id ? "border-gold-text ring-1 ring-gold-text" : undefined}>
              <h3 className="font-display text-xl font-semibold">{p.name}</h3>
              <p className="mt-2 font-display text-3xl font-semibold text-gold-text">
                {money(p.perPerson)}<span className="text-base font-normal text-ink-muted"> / person</span>
              </p>
              <p className="mt-2 text-ink-muted">{p.line}</p>
              <Button variant={packageId === p.id ? "primary" : "secondary"} size="sm" className="mt-5"
                aria-pressed={packageId === p.id} onClick={() => setPackageId(p.id)}>
                {packageId === p.id ? <><Check className="size-4" aria-hidden /> In estimator</> : "Use in estimator"}
              </Button>
            </Card>
          ))}
        </div>
      </section>

      <section className="bg-surface/50">
        <div className="container-x grid items-start gap-10 py-14 sm:py-20 lg:grid-cols-2">
          <div>
            <div className="flex flex-col items-start gap-3">
              <SectionHeading eyebrow="Live estimator" title="Price your event"
                line="Sample pricing for this demo — your confirmed quote comes from our team." />
              <SampleBadge />
            </div>
            <Card className="mt-8 space-y-6">
              <Field id="cat-est-package" label="Package" required>
                <SelectInput id="cat-est-package" value={packageId}
                  onChange={(e) => {
                    const pkg = PACKAGES.find((p) => p.id === e.target.value);
                    if (pkg) setPackageId(pkg.id);
                  }}>
                  {PACKAGES.map((p) => <option key={p.id} value={p.id}>{p.name} — {money(p.perPerson)}/person</option>)}
                </SelectInput>
              </Field>
              <div>
                <p className="mb-1.5 text-sm font-semibold">Guests <span aria-hidden className="text-error">*</span>
                  <span className="ml-2 font-normal text-ink-muted">minimum 10</span></p>
                <Stepper id="cat-est-guests" label="guests" value={guests} min={10} max={500}
                  onChange={setGuests} error={errors.guests} />
                {errors.guests && <p id="cat-est-guests-error" role="alert" className="mt-1.5 text-sm font-medium text-error">{errors.guests}</p>}
              </div>
              <fieldset>
                <legend className="text-sm font-semibold">Extras <span className="font-normal text-ink-muted">(Optional)</span></legend>
                <div className="mt-2 space-y-2">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input border border-line bg-surface px-4 py-2.5 has-checked:border-gold-text">
                    <input type="checkbox" checked={delivery} onChange={(e) => setDelivery(e.target.checked)} className="size-5 accent-[#7a5a1e]" />
                    <Truck className="size-5 shrink-0 text-gold-text" aria-hidden />
                    <span className="flex-1">Delivery within the city</span>
                    <span className="font-semibold">+{money(DELIVERY_FEE)}</span>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input border border-line bg-surface px-4 py-2.5 has-checked:border-gold-text">
                    <input type="checkbox" checked={setup} onChange={(e) => setSetup(e.target.checked)} className="size-5 accent-[#7a5a1e]" />
                    <Users className="size-5 shrink-0 text-gold-text" aria-hidden />
                    <span className="flex-1">Setup &amp; serving staff</span>
                    <span className="font-semibold">+{money(SETUP_FEE)}</span>
                  </label>
                </div>
              </fieldset>
              <div aria-live="polite">
                <SummaryRow label={`${pkg.name} × ${guests} guests`} value={moneyExact(estimate.food)} />
                {delivery && <SummaryRow label="Delivery" value={moneyExact(DELIVERY_FEE)} />}
                {setup && <SummaryRow label="Setup & serving staff" value={moneyExact(SETUP_FEE)} />}
                <SummaryRow strong label="Estimated total" value={moneyExact(estimate.total)} />
                <SummaryRow muted label="All-in per person" value={moneyExact(estimate.perPersonAllIn)} />
              </div>
              <p className="text-sm text-ink-muted">
                Excludes tax. A 25% deposit confirms your date once we quote; final guest
                count locks 48 hours ahead.
              </p>
            </Card>
          </div>

          <div>
            <SectionHeading eyebrow="Enquire" title="Tell us about the event"
              line="We reply within 4 working hours with availability and a confirmed quote." />
            <div className="mt-8">
              {code ? (
                <SuccessCard code={code} title="Enquiry sent"
                  line={`Thanks ${form.name.split(" ")[0]} — catering for ${guests} guests is with our team. Expect a reply at ${form.email} within 4 working hours. Quote reference ${code} if you call.`}>
                  <Button variant="secondary" onClick={() => setCode(null)}>Send another enquiry</Button>
                </SuccessCard>
              ) : (
                <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="cat-name" label="Your name" required error={errors.name}>
                      <TextInput id="cat-name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Ruth Adeyemi" />
                    </Field>
                    <Field id="cat-phone" label="Phone" required error={errors.phone}>
                      <TextInput id="cat-phone" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="+1 555 010 2211" />
                    </Field>
                  </div>
                  <Field id="cat-email" label="Email" required error={errors.email}>
                    <TextInput id="cat-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} placeholder="name@example.com" />
                  </Field>
                  <Field id="cat-date" label="Event date" required error={errors.date}>
                    <TextInput id="cat-date" type="date" min={restaurantTodayISO()} value={form.date} onChange={set("date")} error={errors.date} />
                  </Field>
                  <p className="rounded-md bg-surface/70 px-4 py-3 text-sm text-ink-muted">
                    Enquiring for <strong className="text-ink">{pkg.name}</strong>,{" "}
                    <strong className="text-ink">{guests} guests</strong>
                    {delivery ? ", with delivery" : ", pickup"}
                    {setup ? " and serving staff" : ""} — estimated{" "}
                    <strong className="text-ink">{moneyExact(estimate.total)}</strong> (sample).
                    Adjust in the estimator and this updates.
                  </p>
                  <Field id="cat-message" label="Venue, dietary needs, anything else" optional error={errors.message}>
                    <TextArea id="cat-message" value={form.message} onChange={set("message")} error={errors.message}
                      placeholder="Where is the event? Any allergies or dietary requirements?" />
                  </Field>
                  <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
                    <Send className="size-5" aria-hidden /> Send enquiry
                  </Button>
                  <p className="text-sm text-ink-muted">No payment now — quote first, deposit only when you confirm.</p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
