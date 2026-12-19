import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { countLabel, isRealISODate } from "@/lib/format";
import { Skeleton } from "@/components/ui/misc";
import { WaitlistForm, type WaitlistPrefill } from "@/features/reservations/waitlist-form";

export const metadata: Metadata = pageMetadata({
  title: "Waitlist",
  description: "Join the Ember & Oak waitlist — we text you when your table is ready and hold it for 10 minutes. Tonight's quoted walk-in wait is about 25 minutes.",
  path: "/waitlist",
});

interface PrefillSearchParams {
  area?: string | string[]; guests?: string | string[];
  date?: string | string[]; time?: string | string[];
}
function parsePrefill(params: PrefillSearchParams): WaitlistPrefill {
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

export default async function WaitlistPage({
  searchParams,
}: {
  searchParams: Promise<PrefillSearchParams>;
}) {
  const prefill = parsePrefill(await searchParams);
  return (
    <>
      <section className="on-dark relative overflow-hidden bg-secondary text-on-dark">
        <Image
          src="/images/gallery-bar.webp"
          alt="The hearth bar, bottles on shelves in low light"
          fill preload fetchPriority="high" sizes="100vw" className="object-cover opacity-30"
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-secondary/90 via-secondary/70 to-secondary/35" />
        <div className="container-x relative py-16 sm:py-20">
          <p className="eyebrow">Waitlist</p>
          <h1 className="mt-2 max-w-2xl font-display text-4xl font-semibold leading-tight sm:text-5xl">
            No booking? Join the list
          </h1>
          <p className="mt-3 max-w-xl text-lg text-on-dark/85">
            Tonight&apos;s quoted walk-in wait is about {countLabel(RESTAURANT.walkInWaitMinutes, "minute")}.
            We text you when your table is ready and hold it for 10 minutes — have a drink at
            the hearth bar meanwhile.
          </p>
        </div>
      </section>
      <section className="container-x py-12 sm:py-16">
        <Suspense
          fallback={
            <div className="space-y-4" aria-label="Loading the waitlist form">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-64 w-full" />
            </div>
          }
        >
          <WaitlistForm prefill={prefill} />
        </Suspense>
        <p className="mt-10 text-ink-muted">
          Planning ahead instead?{" "}
          <Link href="/reservations" className="font-semibold text-gold-text underline-offset-4 hover:underline">
            Book a table
          </Link>{" "}
          up to {countLabel(RESTAURANT.bookingWindowDays, "day")} out — or call{" "}
          <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
            {RESTAURANT.phone}
          </a>.
        </p>
      </section>
    </>
  );
}
