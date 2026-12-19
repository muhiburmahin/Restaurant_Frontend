"use client";

import { useState } from "react";
import { Building2, Check, CircleAlert, Minus, Plus } from "lucide-react";
import { apiErrorMessage, apiPost, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { dollarsToCents } from "@/lib/api/mappers";
import { confirmationCode, countLabel, money, moneyExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { FocusOnMount } from "@/components/ui/focus-on-mount";
import { focusFirstError } from "@/features/reservations/booking";
import type { CorporateValues } from "./schemas";

type CorporateErrors = Partial<Record<keyof CorporateValues, string>>;
/** Backend CorporateEnquiryDto — distinct from the form values. */
interface CorporatePayload {
  companyName: string; contactName: string; contactEmail: string;
  quantity: number; amountPerCardCents: number; message: string;
}

const CARD_VALUES = [25, 50, 75, 100, 150, 250] as const;
type CardValue = (typeof CARD_VALUES)[number];

export function CorporateGiftCards() {
  const { toast } = useToast();
  const [cardValue, setCardValue] = useState<CardValue>(50);
  const [quantity, setQuantity] = useState(25);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [guests, setGuests] = useState("25");
  const [errors, setErrors] = useState<CorporateErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ code: string; isSample: boolean } | null>(null);

  const bulkTotal = cardValue * quantity;
  const clearError = (key: keyof CorporateValues) =>
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  async function submit() {
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ corporateSchema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const values: Omit<CorporateValues, "guests"> & { guests: number | undefined } = {
      corpName: name, corpEmail: email, company,
      guests: guests.trim() === "" ? undefined : Number(guests),
    };
    const result = corporateSchema.safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, ["corpName", "corpEmail", "company", "guests"]);
      return;
    }
    setErrors({});
    setSubmitting(true);
    const fallbackCode = confirmationCode("EO-CORP");
    try {
      // Backend CorporateEnquiryDto: companyName/contactName/
      // contactEmail/quantity/amountPerCardCents (server totals).
      const payload: CorporatePayload = {
        companyName: company.trim(), contactName: name.trim(),
        contactEmail: email.trim(), quantity,
        amountPerCardCents: dollarsToCents(cardValue),
        message: `For ${countLabel(Number(guests), "person", "people")}.`,
      };
      const { data, isSample } = await apiPost<{ reference?: string }>(
        ENDPOINTS.giftCorporateEnquiries,
        payload,
        { reference: fallbackCode },
      );
      setSuccess({ code: data.reference ?? fallbackCode, isSample });
      toast("Corporate enquiry sent.");
    } catch (error) {
      setErrors(mapFieldErrors(error, {
        contactName: "corpName", contactEmail: "corpEmail", companyName: "company",
      }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="corporate-heading" className="on-dark rounded-lg bg-secondary p-6 text-on-dark sm:p-8">
      <p className="eyebrow">For teams &amp; clients</p>
      <h2 id="corporate-heading" className="mt-2 flex items-center gap-2 font-display text-2xl font-semibold sm:text-3xl">
        <Building2 className="size-7 text-gold-text" aria-hidden /> Corporate gift cards
      </h2>
      <p className="mt-2 max-w-2xl text-on-dark/80">
        Thank a whole team at once. One invoice, your message on every card, delivery by email
        or printed cards for the office. Tell us the numbers and we reply within{" "}
        <strong className="text-on-dark">4 hours</strong> on business days.
      </p>

      {success ? (
        <FocusOnMount ariaLive="polite" className="mt-6 rounded-md bg-secondary-soft p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-2xl font-semibold">Enquiry {success.code}</h3>
            <div className="flex items-center gap-2">
              {success.isSample && <SampleBadge />}
              <Badge tone="success"><Check className="size-3.5" aria-hidden /> Received</Badge>
            </div>
          </div>
          <p className="mt-3 text-on-dark/85">
            Thanks, {name.trim()} — {quantity} cards of {money(cardValue)} ({moneyExact(bulkTotal)} total)
            for {company.trim()}. We will reply to {email.trim()} within 4 hours on business days
            with a quote and invoice details.
          </p>
          <Button variant="secondaryDark" className="mt-5" onClick={() => setSuccess(null)}>
            Send another enquiry
          </Button>
        </FocusOnMount>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="max-w-xs [&_label]:text-on-dark">
              <Field id="cardValue" label="Value per card">
                <SelectInput id="cardValue" value={cardValue}
                  onChange={(e) => {
                    const value = CARD_VALUES.find((v) => v === Number(e.target.value));
                    if (value) setCardValue(value);
                  }}>
                  {CARD_VALUES.map((v) => <option key={v} value={v}>{money(v)} per card</option>)}
                </SelectInput>
              </Field>
            </div>
            <div>
              <p id="corp-quantity-label" className="text-sm font-semibold">How many cards?</p>
              <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby="corp-quantity-label">
                <BoundButton aria-label="Ten fewer cards" atBound={quantity <= 10}
                  onClick={() => setQuantity((q) => Math.max(10, q - 10))}
                  className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-on-dark/70 aria-disabled:opacity-40">
                  <Minus className="size-5" aria-hidden />
                </BoundButton>
                <span aria-live="polite" className="min-w-16 text-center text-lg font-semibold">
                  {quantity} cards
                </span>
                <BoundButton aria-label="Ten more cards" atBound={quantity >= 1000}
                  onClick={() => setQuantity((q) => Math.min(1000, q + 10))}
                  className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-on-dark/70 aria-disabled:opacity-40">
                  <Plus className="size-5" aria-hidden />
                </BoundButton>
              </div>
              <p className="mt-2 text-sm text-on-dark/70">Corporate orders start at 10 cards.</p>
            </div>
            <dl className="space-y-1.5 rounded-md bg-secondary-soft p-5 text-[15px]">
              <div className="flex justify-between gap-4">
                <dt>{money(cardValue)} × {quantity} cards</dt>
                <dd>{moneyExact(bulkTotal)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>No service fee</dt>
                <dd>$0</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-line-dark pt-2 text-base font-semibold">
                <dt>Bulk total</dt>
                <dd>{moneyExact(bulkTotal)}</dd>
              </div>
            </dl>
          </div>

          <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}
            className="space-y-5 [&_label]:text-on-dark">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="corpName" label="Your name" required
                error={errors.corpName}>
                <TextInput id="corpName" autoComplete="name" value={name} error={errors.corpName}
                  placeholder="e.g. Alex Park"
                  onChange={(e) => { setName(e.target.value); clearError("corpName"); }} />
              </Field>
              <Field id="corpEmail" label="Work email" required error={errors.corpEmail}>
                <TextInput id="corpEmail" type="email" autoComplete="email" value={email}
                  error={errors.corpEmail} placeholder="alex@company.com"
                  onChange={(e) => { setEmail(e.target.value); clearError("corpEmail"); }} />
              </Field>
              <Field id="company" label="Company" required error={errors.company}>
                <TextInput id="company" autoComplete="organization" value={company}
                  error={errors.company} placeholder="e.g. Northwind Studio"
                  onChange={(e) => { setCompany(e.target.value); clearError("company"); }} />
              </Field>
              <Field id="guests" label="People receiving cards" required error={errors.guests}
                hint="Roughly is fine — we confirm in the quote">
                <TextInput id="guests" inputMode="numeric" value={guests} error={errors.guests}
                  placeholder="e.g. 25"
                  onChange={(e) => { setGuests(e.target.value.replace(/[^0-9]/g, "")); clearError("guests"); }} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" loading={submitting}>Request a quote</Button>
              <p className="text-sm text-on-dark/75">Reply within 4 hours on business days.</p>
            </div>
            {Object.values(errors).some(Boolean) && (
              <p className="flex items-start gap-1.5 text-sm font-medium text-on-dark">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                A few fields need attention above — each one says exactly what to fix.
              </p>
            )}
          </form>
        </div>
      )}
    </section>
  );
}
