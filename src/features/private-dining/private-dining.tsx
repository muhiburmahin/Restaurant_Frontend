"use client";
import { CalendarDays, Check, Clock, TriangleAlert, Users } from "lucide-react";
import Image from "next/image";
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, Card, SampleBadge, SectionHeading } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { Stepper, SuccessCard, SummaryRow, focusFirstInvalid, submitEnquiry } from "@/features/public-content/shared";
import { apiErrorMessage, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { money, moneyExact, restaurantTodayISO } from "@/lib/format";
import type { Suite } from "@/lib/types";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";

export const SET_MENUS = [
  { id: "a", name: "Set Menu A — Hearth Classics", perPerson: 65, line: "Charred leeks to start, ember steak or cedar salmon, burnt honey tart." },
  { id: "b", name: "Set Menu B — Chef's Table", perPerson: 85, line: "Five courses from the pass, family-style sides, oak-smoked ice cream." },
  { id: "c", name: "Set Menu C — Full Fire", perPerson: 110, line: "Whole-room tasting with counter seats, pairings poured by our bar lead." },
] as const;
export type SetMenuId = (typeof SET_MENUS)[number]["id"];

const ADD_ONS = [
  { id: "bar", label: "Private bar service", price: 350 },
  { id: "cake", label: "Celebration cake", price: 85 },
  { id: "flowers", label: "Seasonal flowers & candles", price: 120 },
] as const;
type AddOnId = (typeof ADD_ONS)[number]["id"];

const BUDGETS = ["Under $1,000", "$1,000–$2,000", "$2,000–$3,500", "$3,500–$6,000", "Over $6,000"] as const;
type Budget = (typeof BUDGETS)[number];

const enquirySchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  date: z.string().min(1, "Choose your event date.").refine(
    (v) => v >= restaurantTodayISO(), "That date has passed — choose a future date for your event."),
  guests: z.number().int().min(2, "Private dining starts at 2 guests.").max(200, "For more than 200 guests, call us and we'll plan it together."),
  occasion: z.string().trim().max(80, "Keep the occasion under 80 characters."),
  suite: z.string().min(1, "Choose a suite — or pick “Not sure yet” and we'll advise."),
  budget: z.string(),
  dietary: z.string().trim().max(300, "Keep dietary notes under 300 characters."),
  message: z.string().trim().max(1000, "Keep your message under 1,000 characters."),
});

type EnquiryValues = z.infer<typeof enquirySchema>;
/** Budget is a known option or unset; the schema accepts any string. */
type EnquiryFormValues = Omit<EnquiryValues, "suite" | "budget"> & { budget: Budget | "" };
type EnquiryErrors = Partial<Record<keyof EnquiryValues, string>>;
/** Backend CreateEnquiryDto (PRIVATE_DINING) — distinct from form values. */
interface PrivateDiningPayload {
  type: "PRIVATE_DINING";
  guestName: string; guestEmail: string; guestPhone: string;
  eventDate: string; guests: number;
  occasion?: string; budgetRange?: string; suiteId?: string;
  dietaryNote?: string; message: string;
}

export function PrivateDining({ suites }: { suites: Suite[] }) {
  const { toast } = useToast();
  const [suiteId, setSuiteId] = useState(suites[0]?.id ?? "");
  const [guests, setGuests] = useState(14);
  const [menuId, setMenuId] = useState<SetMenuId>(SET_MENUS[1].id);
  const [addOns, setAddOns] = useState<AddOnId[]>([]);
  const [form, setForm] = useState<EnquiryFormValues>({
    name: "", email: "", phone: "", date: "", guests: 14,
    occasion: "", budget: "", dietary: "", message: "",
  });
  const [errors, setErrors] = useState<EnquiryErrors>({});
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const suite = suites.find((s) => s.id === suiteId) ?? suites[0];
  const menu = SET_MENUS.find((m) => m.id === menuId) ?? SET_MENUS[0];
  const estimate = useMemo(() => {
    const food = menu.perPerson * guests;
    const extras = ADD_ONS.filter((a) => addOns.includes(a.id)).reduce((sum, a) => sum + a.price, 0);
    const total = food + suite.roomFee + extras;
    return { food, extras, total, deposit: total * 0.25 };
  }, [menu, guests, suite, addOns]);

  const overCapacity = guests > suite.seated;
  const largerSuite = suites.filter((s) => s.seated >= guests).sort((a, b) => a.seated - b.seated)[0];
  const shortfall = suite.minimumSpend - estimate.total;

  function enquire(id: string) {
    setSuiteId(id);
    document.getElementById("pd-enquiry")?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("pd-name")?.focus({ preventScroll: true });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = enquirySchema.safeParse({ ...form, suite: suiteId });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      // Backend CreateEnquiryDto (type PRIVATE_DINING). Set-menu and
      // add-on ids in this UI are sample ids, not backend ids, so
      // they travel in the message instead of as foreign keys.
      const d = parsed.data;
      const payload: PrivateDiningPayload = {
        type: "PRIVATE_DINING",
        guestName: d.name, guestEmail: d.email, guestPhone: d.phone,
        eventDate: d.date, guests,
        occasion: d.occasion || undefined,
        budgetRange: d.budget || undefined,
        suiteId: suiteId || undefined,
        dietaryNote: d.dietary || undefined,
        message: [
          d.message,
          `Set menu: ${menu.name}.`,
          addOns.length ? `Add-ons: ${addOns.join(", ")}.` : "",
          `Estimate shown: ${moneyExact(estimate.total)}.`,
        ].filter(Boolean).join(" "),
      };
      const ref = await submitEnquiry(ENDPOINTS.enquiries, payload, "EO-PD");
      setCode(ref);
      toast(`Enquiry sent — reference ${ref}. We reply within 4 working hours.`);
    } catch (error) {
      setErrors(mapFieldErrors(error, {
        guestName: "name", guestEmail: "email", guestPhone: "phone",
        eventDate: "date", budgetRange: "budget", dietaryNote: "dietary",
      }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  const set = (key: Exclude<keyof EnquiryFormValues, "guests" | "budget">) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      {/* Suites */}
      <section className="container-x py-14 sm:py-20">
        <div className="flex flex-col items-start gap-3">
          <SectionHeading eyebrow="The rooms" title="Three ways to gather"
            line="Every suite includes a dedicated server and the full hearth menu. Prices below are sample data for this demo." />
          <SampleBadge />
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {suites.map((s) => (
            <article key={s.id} className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface/60 shadow-sm">
              <div className="relative aspect-[4/3]">
                <Image src={s.imageUrl} alt={s.imageAlt} fill sizes="(min-width: 768px) 380px, 100vw" className="object-cover" />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <h3 className="font-display text-2xl font-semibold">{s.name}</h3>
                <ul className="mt-3 space-y-1.5 text-[15px] text-ink-muted">
                  <li className="flex items-center gap-2"><Users className="size-4 shrink-0 text-gold-text" aria-hidden />
                    Seats {s.seated} · standing {s.standing}</li>
                  <li className="flex items-center gap-2"><Clock className="size-4 shrink-0 text-gold-text" aria-hidden />{s.hours}</li>
                  <li>Minimum spend <strong className="text-ink">{money(s.minimumSpend)}</strong></li>
                  <li>Room fee <strong className="text-ink">{money(s.roomFee)}</strong></li>
                </ul>
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {s.features.map((f) => <li key={f}><Badge>{f}</Badge></li>)}
                </ul>
                <Button className="mt-6 w-full" variant={suiteId === s.id ? "primary" : "secondary"}
                  onClick={() => enquire(s.id)}>
                  Enquire — {s.name}
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Set menus */}
      <section className="bg-surface/50">
        <div className="container-x py-14 sm:py-20">
          <div className="flex flex-col items-start gap-3">
            <SectionHeading eyebrow="Set menus" title="Priced per person, no surprises"
              line="Dietary versions of every course — tell us 48 hours ahead and the kitchen plans around your guests." />
            <SampleBadge />
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {SET_MENUS.map((m) => (
              <Card key={m.id} className={menuId === m.id ? "border-gold-text ring-1 ring-gold-text" : undefined}>
                <h3 className="font-display text-xl font-semibold">{m.name}</h3>
                <p className="mt-2 font-display text-3xl font-semibold text-gold-text">
                  {money(m.perPerson)}<span className="text-base font-normal text-ink-muted"> / person</span>
                </p>
                <p className="mt-2 text-ink-muted">{m.line}</p>
                <Button variant={menuId === m.id ? "primary" : "secondary"} size="sm" className="mt-5"
                  aria-pressed={menuId === m.id} onClick={() => setMenuId(m.id)}>
                  {menuId === m.id ? <><Check className="size-4" aria-hidden /> In estimator</> : "Use in estimator"}
                </Button>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Estimator + enquiry */}
      <section className="container-x py-14 sm:py-20">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div>
            <div className="flex flex-col items-start gap-3">
              <SectionHeading eyebrow="Live estimator" title="What will it cost?"
                line="Move the numbers — the total updates instantly. Final quote confirmed by our team." />
              <SampleBadge />
            </div>
            <Card className="mt-8 space-y-6">
              <Field id="pd-est-suite" label="Suite" required>
                <SelectInput id="pd-est-suite" value={suiteId} onChange={(e) => setSuiteId(e.target.value)}>
                  {suites.map((s) => <option key={s.id} value={s.id}>{s.name} — seats {s.seated}</option>)}
                </SelectInput>
              </Field>
              <div>
                <p id="pd-est-guests-label" className="mb-1.5 text-sm font-semibold">Guests <span aria-hidden className="text-error">*</span></p>
                <Stepper id="pd-est-guests" label="guests" value={guests} min={2} max={200}
                  onChange={(n) => { setGuests(n); setForm((f) => ({ ...f, guests: n })); }}
                  error={overCapacity ? "capacity" : undefined} />
                {overCapacity && (
                  <p id="pd-est-guests-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {suite.name} seats {suite.seated} — {guests} guests exceeds its capacity.
                    {largerSuite
                      ? <> The {largerSuite.name} seats {largerSuite.seated} and fits your party.</>
                      : <> No single suite seats {guests}; ask us about a full buyout plan.</>}
                  </p>
                )}
              </div>
              <fieldset>
                <legend className="text-sm font-semibold">Set menu <span aria-hidden className="text-error">*</span></legend>
                <div className="mt-2 space-y-2">
                  {SET_MENUS.map((m) => (
                    <label key={m.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input border border-line bg-surface px-4 py-2.5 has-checked:border-gold-text">
                      <input type="radio" name="pd-menu" value={m.id} checked={menuId === m.id}
                        onChange={() => setMenuId(m.id)} className="size-5 accent-[#7a5a1e]" />
                      <span className="flex-1">{m.name}</span>
                      <span className="font-semibold">{money(m.perPerson)}/person</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="text-sm font-semibold">Add-ons <span className="font-normal text-ink-muted">(Optional)</span></legend>
                <div className="mt-2 space-y-2">
                  {ADD_ONS.map((a) => (
                    <label key={a.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input border border-line bg-surface px-4 py-2.5 has-checked:border-gold-text">
                      <input type="checkbox" checked={addOns.includes(a.id)} className="size-5 accent-[#7a5a1e]"
                        onChange={(e) => setAddOns((prev) => e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id))} />
                      <span className="flex-1">{a.label}</span>
                      <span className="font-semibold">+{money(a.price)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div aria-live="polite">
                <SummaryRow label={`${menu.name.split(" — ")[0]} × ${guests} guests`} value={moneyExact(estimate.food)} />
                <SummaryRow label={`${suite.name} room fee`} value={moneyExact(suite.roomFee)} />
                {estimate.extras > 0 && <SummaryRow label="Add-ons" value={moneyExact(estimate.extras)} />}
                <SummaryRow strong label="Estimated total" value={moneyExact(estimate.total)} />
                <SummaryRow muted label="Deposit to confirm (25%)" value={moneyExact(estimate.deposit)} />
              </div>
              {shortfall > 0 && !overCapacity && (
                <p role="alert" className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 px-4 py-3 text-sm font-medium text-warning">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Heads up: {moneyExact(estimate.total)} is {moneyExact(shortfall)} below the {suite.name}
                  {" "}minimum spend of {money(suite.minimumSpend)}. Add a course or add-on, or ask us —
                  we can often flex on quieter nights.
                </p>
              )}
              <p className="text-sm text-ink-muted">
                Estimate excludes tax and any drinks beyond your add-ons. Deposit is 25% of the
                confirmed quote; balance on the night.
              </p>
            </Card>
          </div>

          <div id="pd-enquiry" className="scroll-mt-28">
            <SectionHeading eyebrow="Enquire" title="Tell us about your night"
              line="We reply within 4 working hours with availability and a confirmed quote." />
            <div className="mt-8">
              {code ? (
                <SuccessCard code={code} title="Enquiry sent"
                  line={`Thanks ${form.name.split(" ")[0]} — your ${suite.name} enquiry is with our events team. Expect a reply at ${form.email} within 4 working hours. Quote reference ${code} if you call.`}>
                  <Button variant="secondary" onClick={() => setCode(null)}>Send another enquiry</Button>
                </SuccessCard>
              ) : (
                <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="pd-name" label="Your name" required error={errors.name}>
                      <TextInput id="pd-name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Maya Rahman" />
                    </Field>
                    <Field id="pd-phone" label="Phone" required error={errors.phone}>
                      <TextInput id="pd-phone" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="+1 555 010 2211" />
                    </Field>
                  </div>
                  <Field id="pd-email" label="Email" required error={errors.email}>
                    <TextInput id="pd-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} placeholder="name@example.com" />
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="pd-date" label="Event date" required error={errors.date}>
                      <TextInput id="pd-date" type="date" min={restaurantTodayISO()} value={form.date} onChange={set("date")} error={errors.date} />
                    </Field>
                    <div>
                      <p className="mb-1.5 text-sm font-semibold">Guests <span aria-hidden className="text-error">*</span></p>
                      <Stepper id="pd-guests" label="guests" value={form.guests} min={2} max={200}
                        onChange={(n) => { setForm((f) => ({ ...f, guests: n })); setGuests(n); }}
                        error={errors.guests} />
                      {errors.guests && <p id="pd-guests-error" role="alert" className="mt-1.5 text-sm font-medium text-error">{errors.guests}</p>}
                    </div>
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="pd-suite" label="Suite" required error={errors.suite}>
                      <SelectInput id="pd-suite" value={suiteId} onChange={(e) => setSuiteId(e.target.value)} error={errors.suite}>
                        {suites.map((s) => <option key={s.id} value={s.id}>{s.name} — seats {s.seated}</option>)}
                      </SelectInput>
                    </Field>
                    <Field id="pd-occasion" label="Occasion" optional error={errors.occasion}>
                      <TextInput id="pd-occasion" value={form.occasion} onChange={set("occasion")} error={errors.occasion} placeholder="Birthday, work dinner…" />
                    </Field>
                  </div>
                  <Field id="pd-budget" label="Budget range" optional>
                    <SelectInput id="pd-budget" value={form.budget}
                      onChange={(e) => setForm((f) => ({
                        ...f, budget: BUDGETS.find((b) => b === e.target.value) ?? "",
                      }))}>
                      <option value="">Prefer not to say</option>
                      {BUDGETS.map((b) => <option key={b} value={b}>{b}</option>)}
                    </SelectInput>
                  </Field>
                  <Field id="pd-dietary" label="Dietary needs" optional error={errors.dietary}
                    hint="Allergies and dietary requirements — we plan menus 48 hours ahead.">
                    <TextInput id="pd-dietary" value={form.dietary} onChange={set("dietary")} error={errors.dietary} placeholder="e.g. 2 vegetarian, 1 nut allergy" />
                  </Field>
                  <Field id="pd-message" label="Anything else" optional error={errors.message}>
                    <TextArea id="pd-message" value={form.message} onChange={set("message")} error={errors.message}
                      placeholder="Timing, surprises, speeches — tell us the shape of the night." />
                  </Field>
                  <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
                    <CalendarDays className="size-5" aria-hidden /> Send enquiry
                  </Button>
                  <p className="text-sm text-ink-muted">
                    No payment now. A 25% deposit confirms your date once we quote.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
