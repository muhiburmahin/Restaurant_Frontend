import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Image from "next/image";
import { Accessibility, Bike, Bus, Car, Mail, MapPin, Phone, SquareParking } from "lucide-react";
import { Card, SectionHeading } from "@/components/ui/misc";
import { PageHero } from "@/features/public-content/shared";
import { ContactForm, HoursTable, StatusStrip } from "@/features/visit/visit";
import { RESTAURANT } from "@/lib/constants/restaurant";

export const metadata: Metadata = pageMetadata({
  title: "Visit Us",
  description: "Find Ember & Oak — address, opening hours, directions, parking, transit, accessibility and contact form.",
  path: "/contact",
});

const destination = encodeURIComponent(`Ember & Oak, ${RESTAURANT.address}`);
const DIRECTIONS = [
  { label: "Drive", mode: "driving" },
  { label: "Transit", mode: "transit" },
  { label: "Walk", mode: "walking" },
];

const GETTING_HERE = [
  { icon: SquareParking, title: "Parking", line: "Validated parking for 2 hours at the Hearth Lane garage, a 2-minute walk from our door. Bring your ticket — we stamp it." },
  { icon: Bus, title: "Transit", line: "Downtown station is a 5-minute walk. Buses stop on Hearth Lane itself, right outside the warm windows." },
  { icon: Car, title: "Rideshare & taxi", line: "Ask for 128 Hearth Lane — there's a marked drop-off bay directly in front of the restaurant." },
  { icon: Bike, title: "Bike", line: "Covered racks for 12 bikes beside the terrace, with a repair stand and pump if the ride home needs help." },
];

export default function VisitPage() {
  return (
    <>
      <PageHero eyebrow="Visit us" title="Find the warm windows"
        line={`${RESTAURANT.address} — follow the smell of oak smoke. Walk-ins welcome at the hearth bar; bookings recommended for the dining room.`} />

      <section className="container-x py-12 sm:py-16">
        <StatusStrip />

        <div className="mt-10 grid items-start gap-10 lg:grid-cols-2">
          <div>
            <figure className="relative aspect-[4/3] overflow-hidden rounded-lg shadow-md">
              <Image src="/images/location-frontage.webp" alt="Ember & Oak frontage at night, warmly lit windows"
                fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
            </figure>
            <div className="mt-6 space-y-2 text-lg">
              <p className="flex items-center gap-2.5">
                <MapPin className="size-5 shrink-0 text-gold-text" aria-hidden /> {RESTAURANT.address}
              </p>
              <p>
                <a href={RESTAURANT.phoneHref} className="inline-flex min-h-11 items-center gap-2.5 font-semibold text-gold-text underline-offset-4 hover:underline">
                  <Phone className="size-5" aria-hidden /> {RESTAURANT.phone}
                </a>
              </p>
              <p>
                <a href={`mailto:${RESTAURANT.email}`} className="inline-flex min-h-11 items-center gap-2.5 font-semibold text-gold-text underline-offset-4 hover:underline">
                  <Mail className="size-5" aria-hidden /> {RESTAURANT.email}
                </a>
              </p>
            </div>
            <p className="mt-2 text-sm text-ink-muted">Demo address — directions open a maps search for it.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {DIRECTIONS.map((d) => (
                <a key={d.mode} target="_blank" rel="noopener noreferrer"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=${d.mode}`}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-secondary px-7 py-3 text-[15px] font-semibold text-ink transition-colors hover:bg-secondary hover:text-on-dark">
                  Directions — {d.label}
                </a>
              ))}
            </div>
          </div>

          <div>
            <SectionHeading eyebrow="Opening hours" title="Venue & kitchen" />
            <div className="mt-6">
              <HoursTable />
            </div>
            <p className="mt-4 text-ink-muted">
              Last kitchen orders are taken at kitchen close. The bar pours until venue close.
              Closed Mondays.
            </p>
            <Card className="mt-6">
              <h3 className="flex items-center gap-2 font-display text-xl font-semibold">
                <Accessibility className="size-6 text-gold-text" aria-hidden /> Accessibility
              </h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-muted">
                <li>Step-free entrance and accessible WC on the ground floor.</li>
                <li>Both private suites are wheelchair accessible.</li>
                <li>Large-print and screen-reader-friendly menus — ask any of the team.</li>
                <li>Assistance dogs welcome, water bowl included.</li>
                <li>Quieter early sittings (5–6 PM) if noise is a barrier — note it when booking.</li>
              </ul>
            </Card>
          </div>
        </div>

        <div className="mt-14">
          <SectionHeading eyebrow="Getting here" title="Every way in" />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {GETTING_HERE.map((g) => (
              <Card key={g.title}>
                <g.icon className="size-7 text-gold-text" aria-hidden />
                <h3 className="mt-3 font-display text-xl font-semibold">{g.title}</h3>
                <p className="mt-1.5 text-ink-muted">{g.line}</p>
              </Card>
            ))}
          </div>
        </div>

        <div className="mt-14 grid items-start gap-10 lg:grid-cols-[1fr_1.2fr]">
          <SectionHeading eyebrow="Contact" title="Ask us anything"
            line="A person replies within one working day. For tonight's table, calling is fastest." />
          <ContactForm />
        </div>
      </section>
    </>
  );
}
