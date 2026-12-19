import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Image from "next/image";
import { Suspense } from "react";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { countLabel, isRealISODate } from "@/lib/format";
import { Skeleton } from "@/components/ui/misc";
import { ReservationWizard, type ReservationPrefill } from "@/features/reservations/reservation-wizard";

export const metadata: Metadata = pageMetadata({
  title: "Reservations",
  description: "Book a table at Ember & Oak — Dining Room, Chef's Counter, Hearth Bar or Terrace. Guest booking in three steps, free cancellation up to 24 hours before.",
  path: "/reservations",
});

interface PrefillSearchParams {
  area?: string | string[]; guests?: string | string[];
  date?: string | string[]; time?: string | string[];
}
function parsePrefill(params: PrefillSearchParams): ReservationPrefill {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const area = one(params.area);
  const guestsRaw = Number(one(params.guests));
  const date = one(params.date);
  const time = one(params.time);
  return {
    area: area && RESTAURANT.areas.includes(area) ? area : undefined,
    guests: Number.isInteger(guestsRaw) && guestsRaw >= 1 ? guestsRaw : undefined,
    date: date && isRealISODate(date) ? date : undefined,
    time: time && time.length <= 12 ? time : undefined,
  };
}

export default async function ReservationsPage({
  searchParams,
}: {
  searchParams: Promise<PrefillSearchParams>;
}) {
  const prefill = parsePrefill(await searchParams);
  return (
    <>
      <section className="on-dark relative overflow-hidden bg-secondary text-on-dark">
        <Image
          src="/images/interior-dining-wide.webp"
          alt="Wide view of the Ember & Oak dining room with wooden tables"
          fill preload fetchPriority="high" sizes="100vw" className="object-cover opacity-45"
        />
        <div className="container-x relative py-16 sm:py-20">
          <p className="eyebrow">Reservations</p>
          <h1 className="mt-2 max-w-2xl font-display text-4xl font-semibold leading-tight sm:text-5xl">
            Book your table by the fire
          </h1>
          <p className="mt-3 max-w-xl text-lg text-on-dark/85">
            Three quick steps, no account needed. Closed Mondays; bookings open{" "}
            {countLabel(RESTAURANT.bookingWindowDays, "day")} ahead.
          </p>
        </div>
      </section>
      <section className="container-x py-12 sm:py-16">
        <Suspense
          fallback={
            <div className="mx-auto max-w-3xl space-y-4" aria-label="Loading the booking form">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          }
        >
          <ReservationWizard prefill={prefill} />
        </Suspense>
      </section>
    </>
  );
}
