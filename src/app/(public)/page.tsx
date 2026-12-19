import { ArrowRight, BadgeCheck, Clock, Gift, MapPin, Phone, Users } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { ScrollReveal } from "@/components/shared/motion";
import { ButtonLink } from "@/components/ui/button";
import { Badge, SampleBadge, SectionHeading, Stars } from "@/components/ui/misc";
import { HeroStatus } from "@/features/home/hero-status";
import { NewsletterForm } from "@/features/home/newsletter-form";
import { QuickReservePanel } from "@/features/home/quick-reserve-panel";
import { DishCard } from "@/features/menu/dish-card";
import { getDishes, getGallery, getReviews, getSuites } from "@/lib/api";
import { countLabel, formatMinutes, formatRating, isVenueOpen, money, zonedClock } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "Ember & Oak — Wood-fired restaurant in Downtown" },
  description:
    "Wood-fired cooking, poured with patience. Book a table, order direct with 0% marketplace commission, private dining, gift cards and events at Ember & Oak, 128 Hearth Lane.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Ember & Oak — Wood-fired restaurant in Downtown",
    url: "/",
    siteName: "Ember & Oak",
    type: "website",
    description: RESTAURANT.tagline,
    images: [{ url: "/images/hero-banner-desktop.webp", alt: "Chef grilling over open flame at the Ember & Oak hearth" }],
  },
};

export const revalidate = 60;

export default async function HomePage() {
  let dishesRes: Awaited<ReturnType<typeof getDishes>>;
  let reviewsRes: Awaited<ReturnType<typeof getReviews>>;
  let suitesRes: Awaited<ReturnType<typeof getSuites>>;
  let galleryRes: Awaited<ReturnType<typeof getGallery>>;
  try {
    [dishesRes, reviewsRes, suitesRes, galleryRes] = await Promise.all([
      getDishes(), getReviews(), getSuites(), getGallery(),
    ]);
  } catch {
    return (
      <>
        <section className="on-dark relative flex min-h-[520px] items-end overflow-hidden bg-secondary sm:min-h-[600px]">
          <Image
            src="/images/hero-banner-desktop.webp"
            alt="Chef grilling over open flame at the Ember & Oak hearth"
            fill
            preload
            fetchPriority="high"
            sizes="100vw"
            className="object-cover opacity-55"
          />
          <div className="container-x relative z-10 py-14 text-on-dark">
            <p className="eyebrow">Ember &amp; Oak · Wood-Fired Kitchen</p>
            <h1 className="mt-2 max-w-2xl font-display text-4xl font-semibold leading-tight sm:text-5xl">
              Wood-fired cooking, poured with patience.
            </h1>
          </div>
        </section>
        <ApiUnavailable heading="Live restaurant data is temporarily unavailable." />
      </>
    );
  }

  const badgeRank = (badges: string[]) =>
    badges.includes("Signature") ? 0 : badges.includes("Chef's pick") ? 1 : 2;
  const signatureDishes = [...dishesRes.data]
    .filter((d) => badgeRank(d.badges) < 2)
    .sort((a, b) => Number(a.isSoldOut) - Number(b.isSoldOut) || badgeRank(a.badges) - badgeRank(b.badges))
    .slice(0, 3);

  const pinnedReviews = reviewsRes.data
    .filter((r) => r.pinned && r.status === "published")
    .slice(0, 3);
  const galleryStrip = galleryRes.data.slice(0, 3);

  // Restaurant wall clock (batch 51): server/browser zone gave the wrong
  // day near midnight and "Open now" was claimed at any hour.
  const clock = zonedClock();
  const todayIdx = clock.weekdayIndex; // hours[] starts Monday
  const isMonday = todayIdx === 0;
  const openNow = isVenueOpen(RESTAURANT.hours[todayIdx]?.venue ?? "Closed", clock.minutes) === true;

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="on-dark relative flex min-h-[600px] items-end overflow-hidden bg-secondary sm:min-h-[660px] lg:min-h-[740px]">
        <Image
          src="/images/hero-banner-desktop.webp"
          alt="Chef grilling over open flame at the Ember & Oak hearth"
          fill
          preload
          fetchPriority="high"
          sizes="100vw"
          className="eo-hero-zoom object-cover"
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-secondary via-secondary/55 to-secondary/25" />
        <div className="container-x relative pb-24 pt-40 sm:pb-28">
          <p className="eyebrow eo-fade-up">Ember &amp; Oak · {RESTAURANT.address}</p>
          <h1 className="eo-fade-up eo-delay-1 mt-3 max-w-3xl font-display text-4xl font-semibold leading-[1.08] text-on-dark sm:text-6xl">
            Wood-fired cooking, poured with patience.
          </h1>
          <p className="eo-fade-up eo-delay-2 mt-4 max-w-xl text-lg text-on-dark/85">
            Everything touches oak fire before it touches your table. Book direct, order direct —
            no marketplace taking a cut of your dinner.
          </p>
          <div className="eo-fade-up eo-delay-3 mt-7 flex flex-wrap items-center gap-3">
            <ButtonLink href="/reservations" size="lg">Reserve a table</ButtonLink>
            <ButtonLink href="/menu" size="lg" variant="secondaryDark">View menu</ButtonLink>
            <ButtonLink href="/private-dining" size="lg" variant="ghostDark">
              Private dining <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </div>
          <HeroStatus
            venues={RESTAURANT.hours.map((h) => h.venue)}
            kitchenCloseTime={RESTAURANT.kitchenCloseTime}
            walkInWaitMinutes={RESTAURANT.walkInWaitMinutes}
            initialOpen={openNow}
            initialMonday={isMonday}
          />
        </div>
      </section>

      {/* ---------- Quick reservation (overlaps hero) ---------- */}
      <div className="container-x relative -mt-14 sm:-mt-16">
        <QuickReservePanel />
      </div>

      {/* ---------- Signature dishes ---------- */}
      <section className="container-x py-16 sm:py-20" aria-labelledby="signature-heading">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div id="signature-heading">
            <SectionHeading
              eyebrow="From the hearth"
              title="Signature dishes"
              line="The plates people cross town for — order them direct for pickup or delivery."
            />
          </div>
          <div className="flex items-center gap-3">
            {dishesRes.isSample && <SampleBadge />}
            <ButtonLink href="/menu" variant="secondary">Full menu</ButtonLink>
          </div>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {signatureDishes.map((dish, idx) => (
            <ScrollReveal key={dish.id} delayMs={idx * 75}>
              <DishCard dish={dish} />
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* ---------- Story / chef teaser ---------- */}
      <section className="bg-surface/50 py-16 sm:py-20" aria-labelledby="story-heading">
        <div className="container-x grid items-center gap-10 lg:grid-cols-2">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-lg shadow-md lg:mx-0">
            <Image
              src="/images/chef-portrait.webp"
              alt="The Ember & Oak chef at the hearth"
              fill
              sizes="(max-width:1024px) 90vw, 480px"
              className="object-cover"
            />
          </div>
          <div id="story-heading">
            <SectionHeading
              eyebrow="Our story"
              title="One hearth, no shortcuts"
              line="Ember & Oak started with a single oak-fired hearth and a stubborn idea: cook slowly, season honestly, and let the fire do the talking. No gas line, no freezer shortcuts — just embers, patience and produce from growers we know by name."
            />
            <p className="mt-4 max-w-xl text-lg text-ink-muted">
              Sit at the Chef&apos;s Counter and watch every plate leave the pass, or settle into the
              dining room and let the night take its time.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="/about" variant="secondary">Read our story</ButtonLink>
              <ButtonLink href="/reservations" variant="ghost">
                Book the Chef&apos;s Counter <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Private dining teaser ---------- */}
      <section className="container-x py-16 sm:py-20" aria-labelledby="private-heading">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div id="private-heading">
            <SectionHeading
              eyebrow="Private dining"
              title="Rooms for the nights that matter"
              line="Anniversaries, work celebrations, whole-restaurant buyouts — priced plainly, planned with a human."
            />
          </div>
          <div className="flex items-center gap-3">
            {suitesRes.isSample && <SampleBadge />}
            <ButtonLink href="/private-dining" variant="secondary">Plan an event</ButtonLink>
          </div>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {suitesRes.data.map((suite) => (
            <article
              key={suite.id}
              className="group flex flex-col overflow-hidden rounded-lg border border-line bg-background shadow-sm transition-shadow hover:shadow-card-hover"
            >
              <Link href="/private-dining" className="relative block aspect-[4/3] overflow-hidden" aria-label={`See ${suite.name} in Private Dining`}>
                <Image
                  src={suite.imageUrl}
                  alt={suite.imageAlt}
                  fill
                  sizes="(max-width:640px) 100vw, (max-width:1024px) 50vw, 400px"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </Link>
              <div className="flex flex-1 flex-col gap-2 p-5">
                <h3 className="font-display text-xl font-semibold">{suite.name}</h3>
                <p className="inline-flex items-center gap-1.5 text-[15px] text-ink-muted">
                  <Users className="size-4 text-gold-text" aria-hidden />
                  {suite.seated} seated · {suite.standing} standing
                </p>
                <p className="text-[15px] text-ink-muted">{suite.features.join(" · ")}</p>
                <p className="mt-auto pt-2 text-[15px]">
                  <span className="font-semibold text-gold-text">From {money(suite.minimumSpend)}</span>{" "}
                  <span className="text-ink-muted">minimum spend</span>
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- Gift card band ---------- */}
      <section className="on-dark bg-secondary py-16 text-on-dark sm:py-20" aria-labelledby="gift-heading">
        <div className="container-x grid items-center gap-10 lg:grid-cols-2">
          <div id="gift-heading">
            <p className="eyebrow">Gift cards</p>
            <h2 className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">
              Give someone a night by the fire
            </h2>
            <p className="mt-3 max-w-lg text-lg text-on-dark/80">
              Delivered by email in minutes or printed for the envelope. Never expires, partial
              redemption fine, and the balance always stays on the card.
            </p>
            <div className="mt-6">
              <ButtonLink href="/gift-cards" size="lg">
                <Gift className="size-5" aria-hidden /> Buy a gift card
              </ButtonLink>
            </div>
          </div>
          <div className="relative aspect-[8/5] overflow-hidden rounded-lg shadow-lg">
            <Image
              src="/images/giftcard-preview-01.webp"
              alt="Ember & Oak gift card preview"
              fill
              sizes="(max-width:1024px) 100vw, 560px"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      {/* ---------- Reviews strip ---------- */}
      <section className="container-x py-16 sm:py-20" aria-labelledby="reviews-heading">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div id="reviews-heading">
            <SectionHeading eyebrow="Guest book" title="What the room says" />
            <p className="mt-3 flex flex-wrap items-center gap-2 text-lg">
              <Stars rating={RESTAURANT.averageRating} label={`Rated ${formatRating(RESTAURANT.averageRating)} out of 5`} />
              <strong>{formatRating(RESTAURANT.averageRating)} from {countLabel(RESTAURANT.reviewCount, "review")}</strong>
              {reviewsRes.isSample && <SampleBadge />}
            </p>
          </div>
          <ButtonLink href="/reviews" variant="secondary">Read all reviews</ButtonLink>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {pinnedReviews.map((review) => (
            <figure key={review.id} className="flex flex-col gap-3 rounded-lg border border-line bg-background p-6 shadow-sm">
              <Stars rating={review.rating} />
              <blockquote className="text-[15px] leading-relaxed">“{review.text}”</blockquote>
              <figcaption className="mt-auto space-y-1.5 pt-2">
                <p className="font-semibold">{review.author}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  <span>{review.source}</span>
                  {review.verifiedBooking && (
                    <span className="inline-flex items-center gap-1 font-medium text-success">
                      <BadgeCheck className="size-4" aria-hidden /> Verified booking
                    </span>
                  )}
                  {review.dishTag && <Badge>{review.dishTag}</Badge>}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ---------- Gallery strip ---------- */}
      <section className="bg-surface/50 py-16 sm:py-20" aria-labelledby="gallery-heading">
        <div className="container-x">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div id="gallery-heading">
              <SectionHeading eyebrow="Gallery" title="Inside Ember & Oak" />
            </div>
            <ButtonLink href="/gallery" variant="secondary">View gallery</ButtonLink>
          </div>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {galleryStrip.map((img) => (
              <Link
                key={img.id}
                href={`/gallery/${img.id}`}
                className="group relative block aspect-[4/3] overflow-hidden rounded-lg shadow-sm"
                aria-label={`Open photo: ${img.caption}`}
              >
                <Image
                  src={img.src}
                  alt={img.alt}
                  fill
                  sizes="(max-width:640px) 100vw, (max-width:1024px) 50vw, 400px"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-secondary/85 to-transparent px-4 pb-3 pt-10 font-medium text-on-dark">
                  {img.caption}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Location / hours ---------- */}
      <section className="container-x py-16 sm:py-20" aria-labelledby="visit-heading">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg shadow-md">
            <Image
              src="/images/location-frontage.webp"
              alt="Warmly lit Ember & Oak frontage at night — look for the warm windows"
              fill
              sizes="(max-width:1024px) 100vw, 560px"
              className="object-cover"
            />
          </div>
          <div id="visit-heading">
            <SectionHeading eyebrow="Visit" title="Find the warm windows" />
            <address className="mt-4 space-y-2 text-lg not-italic">
              <p className="flex items-center gap-2">
                <MapPin className="size-5 shrink-0 text-gold-text" aria-hidden /> {RESTAURANT.address}
              </p>
              <p>
                <a href={RESTAURANT.phoneHref} className="inline-flex min-h-11 items-center gap-2 font-semibold text-gold-text underline-offset-4 hover:underline">
                  <Phone className="size-5" aria-hidden /> {RESTAURANT.phone}
                </a>
              </p>
            </address>
            <div className="mt-4 overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-[15px]">
                <caption className="sr-only">Opening hours by day</caption>
                <thead>
                  <tr className="bg-surface/70 text-left">
                    <th scope="col" className="px-4 py-2.5 font-semibold">Day</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Restaurant</th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">Kitchen</th>
                  </tr>
                </thead>
                <tbody>
                  {RESTAURANT.hours.map((row, i) => {
                    const isToday = i === todayIdx;
                    const closed = row.venue === "Closed";
                    return (
                      <tr key={row.day} className={cn("border-t border-line", isToday && "bg-surface font-semibold")}>
                        <th scope="row" className="px-4 py-2.5 text-left font-medium">
                          {row.day}
                          {isToday && <Badge tone="gold" className="ml-2">Today</Badge>}
                        </th>
                        <td className={cn("px-4 py-2.5", closed && "font-semibold text-error")}>{row.venue}</td>
                        <td className={cn("hidden px-4 py-2.5 sm:table-cell", closed && "font-semibold text-error")}>{row.kitchen}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex items-center gap-2 text-[15px] text-ink-muted">
              <Clock className="size-4 shrink-0 text-gold-text" aria-hidden />
              Walk-ins welcome — current wait ~{formatMinutes(RESTAURANT.walkInWaitMinutes)}. <SampleBadge />
            </p>
            <div className="mt-5">
              <ButtonLink href="/contact" variant="secondary">Directions, parking &amp; access</ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Newsletter ---------- */}
      <section className="on-dark bg-secondary py-16 text-on-dark sm:py-20" aria-labelledby="newsletter-heading">
        <div className="container-x grid items-start gap-10 lg:grid-cols-2">
          <div id="newsletter-heading">
            <p className="eyebrow">The ember letter</p>
            <h2 className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">
              First word on tastings and menu changes
            </h2>
            <p className="mt-3 max-w-lg text-lg text-on-dark/80">
              One short letter when something is worth your evening — a new dish, a chef&apos;s counter
              date, a neighbourhood night. Never more than twice a month.
            </p>
          </div>
          <NewsletterForm />
        </div>
      </section>
    </>
  );
}
