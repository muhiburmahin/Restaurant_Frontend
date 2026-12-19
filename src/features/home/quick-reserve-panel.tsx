"use client";
import { CalendarDays, Clock, MapPin, Minus, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { SampleBadge } from "@/components/ui/misc";
import { countLabel, restaurantTodayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";

const TIME_SLOTS = [
  "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM",
  "8:00 PM", "8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM",
] as const;
type TimeSlot = (typeof TIME_SLOTS)[number];
type QuickReserveField = "area" | "guests" | "date" | "time";
type QuickReserveErrors = Partial<Record<QuickReserveField, string>>;

/**
 * Quick-reservation panel overlapping the hero. Validates locally with exact
 * errors, then hands off to /reservations prefilled via query params.
 */
export function QuickReservePanel() {
  const router = useRouter();
  const [area, setArea] = useState<string>(RESTAURANT.areas[0] ?? "");
  const [guests, setGuests] = useState(2);
  const [date, setDate] = useState<string>(() => restaurantTodayISO());
  const [time, setTime] = useState<TimeSlot>("7:00 PM");
  const [errors, setErrors] = useState<QuickReserveErrors>({});

  const minDate = restaurantTodayISO();
  const maxDate = restaurantTodayISO(RESTAURANT.bookingWindowDays);

  function onContinue() {
    const next: QuickReserveErrors = {};
    if (!area) next.area = "Choose where you'd like to sit.";
    if (guests < 1 || guests > RESTAURANT.maxOnlinePartySize) {
      next.guests = `Online booking takes 1–${RESTAURANT.maxOnlinePartySize} guests — larger parties go through Private Dining.`;
    }
    if (!date) {
      next.date = "Choose a date for your table.";
    } else if (date < minDate) {
      next.date = "That date has passed — choose today or later.";
    } else if (date > maxDate) {
      next.date = `Bookings open ${countLabel(RESTAURANT.bookingWindowDays, "day")} ahead — choose a date on or before ${maxDate}.`;
    } else if (new Date(`${date}T12:00:00`).getDay() === 1) {
      next.date = "We're closed on Mondays — pick another day.";
    }
    if (!time) next.time = "Choose a time for your table.";
    setErrors(next);
    const firstInvalid = (["area", "guests", "date", "time"] as const).find((k) => next[k]);
    if (firstInvalid) {
      document.getElementById(`quick-${firstInvalid}`)?.focus();
      return;
    }
    const params = new URLSearchParams({ area, guests: String(guests), date, time });
    router.push(`/reservations?${params.toString()}`);
  }

  return (
    <section
      aria-label="Quick reservation"
      className="relative z-10 rounded-lg border border-line bg-background p-5 shadow-lg sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-semibold">Book a table</h2>
        <SampleBadge />
      </div>
      <p className="mt-1 text-[15px] text-ink-muted">
        Pick a spot and a time — we&apos;ll check live availability on the next step. No account needed.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto] lg:items-start">
        <Field id="quick-area" label="Area" required error={errors.area}>
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-gold-text" aria-hidden />
            <SelectInput
              id="quick-area"
              value={area}
              error={errors.area}
              onChange={(e) => setArea(e.target.value)}
              className="pl-11"
            >
              {RESTAURANT.areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </SelectInput>
          </div>
        </Field>

        <Field id="quick-guests" label="Guests" required error={errors.guests}>
          <div className="flex min-h-12 items-center justify-between rounded-input border border-line bg-surface px-1.5">
            <BoundButton
              id="quick-guests"
              aria-label="One fewer guest"
              atBound={guests <= 1}
              onClick={() => setGuests((g) => Math.max(1, g - 1))}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors hover:bg-background aria-disabled:opacity-40"
            >
              <Minus className="size-4" aria-hidden />
            </BoundButton>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold" aria-live="polite">
              <Users className="size-4 text-gold-text" aria-hidden />
              {guests} {guests === 1 ? "guest" : "guests"}
            </span>
            <BoundButton
              aria-label="One more guest"
              atBound={guests >= RESTAURANT.maxOnlinePartySize}
              onClick={() => setGuests((g) => Math.min(RESTAURANT.maxOnlinePartySize, g + 1))}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors hover:bg-background aria-disabled:opacity-40"
            >
              <Plus className="size-4" aria-hidden />
            </BoundButton>
          </div>
        </Field>

        <Field id="quick-date" label="Date" required error={errors.date}>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-gold-text" aria-hidden />
            <TextInput
              id="quick-date"
              type="date"
              value={date}
              min={minDate}
              max={maxDate}
              error={errors.date}
              onChange={(e) => setDate(e.target.value)}
              className="pl-11"
            />
          </div>
        </Field>

        <Field id="quick-time" label="Time" required error={errors.time}>
          <div className="relative">
            <Clock className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-gold-text" aria-hidden />
            <SelectInput
              id="quick-time"
              value={time}
              error={errors.time}
              onChange={(e) => {
                const slot = TIME_SLOTS.find((t) => t === e.target.value);
                if (slot) setTime(slot);
              }}
              className="pl-11"
            >
              {TIME_SLOTS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </SelectInput>
          </div>
        </Field>

        <div className="sm:col-span-2 lg:col-span-1 lg:pt-7">
          <Button type="button" size="lg" className="w-full lg:w-auto" onClick={onContinue}>
            Check availability
          </Button>
        </div>
      </div>

      {guests >= RESTAURANT.maxOnlinePartySize && (
        <p className="mt-3 text-sm text-ink-muted">
          Planning for more than {RESTAURANT.maxOnlinePartySize}?{" "}
          <Link href="/private-dining" className="font-semibold text-gold-text underline-offset-4 hover:underline">
            See Private Dining
          </Link>{" "}
          — we&apos;ll seat your whole party properly.
        </p>
      )}
      <p className="mt-3 text-sm text-ink-muted">
        Closed Mondays · Bookings open {countLabel(RESTAURANT.bookingWindowDays, "day")} ahead · Parties of{" "}
        {RESTAURANT.depositThreshold}+ hold a ${RESTAURANT.depositPerGuest}/guest pre-authorisation.
      </p>
    </section>
  );
}
