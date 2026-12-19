import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Image from "next/image";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, SampleBadge, SectionHeading, Stars } from "@/components/ui/misc";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { PageHero } from "@/features/public-content/shared";
import { getRestaurantProfile, getStoryContent } from "@/features/public-content/server";
import { getReviews } from "@/lib/api/server";
import { countLabel, ratingSummary } from "@/lib/format";

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: "Our Story",
  description: "How Ember & Oak began — one oak hearth, seasonal sourcing, and the team behind the fire.",
  path: "/about",
});

const TIMELINE = [
  { year: "Year one", title: "One hearth, twelve seats", line: "We opened with a single oak-fired hearth and a short menu written each morning around what the market brought in." },
  { year: "Year two", title: "The dining room grows", line: "The room doubled, the hearth bar opened, and the Chef's Counter put guests right at the pass." },
  { year: "Year three", title: "Private dining", line: "The Oak Room and Hearth Suite opened for celebrations — same fire, your own room." },
  { year: "Today", title: "Direct, always", line: "Bookings and orders come straight to us, so more of every dollar stays with the kitchen and the farms behind it." },
];

const SOURCING = [
  { value: "14", label: "partner farms & makers" },
  { value: "80%", label: "of produce within 100 miles" },
  { value: "2×", label: "menu rewrites each season" },
  { value: "0", label: "freezers for mains — fresh daily" },
];

const TEAM_ROLES = [
  { role: "Head Chef", line: "Writes the menu around the market and tends the hearth's temper — every dish finishes over oak embers." },
  { role: "Sous Chef", line: "Runs the pass on busy nights and trains the line on fire safety, timing and taste." },
  { role: "Pastry Chef", line: "Burnt honey tart, oak-smoked ice cream and the bread programme, baked in the hearth's falling heat." },
  { role: "Bar Lead", line: "Zero-proof spritzes with the same ceremony as the wine list — pairings for every course." },
  { role: "General Manager", line: "Owns the book, private dining and the promise that a direct booking is answered by a person." },
  { role: "Host Lead", line: "The first hello, the waitlist texts, and the table that's ready when you arrive." },
];

export default async function StoryPage() {
  let storyData: Awaited<ReturnType<typeof getStoryContent>>["data"] = null;
  let restaurant: Awaited<ReturnType<typeof getRestaurantProfile>>["data"];
  let reviews: Awaited<ReturnType<typeof getReviews>>["data"] = [];
  let reviewsSample = false;
  try {
    const [storyRes, restRes, revRes] = await Promise.all([
      getStoryContent(),
      getRestaurantProfile(),
      getReviews(),
    ]);
    storyData = storyRes.data;
    restaurant = restRes.data;
    reviews = revRes.data;
    reviewsSample = revRes.isSample;
  } catch {
    return (
      <>
        <PageHero
          eyebrow="Our story"
          title="Cooked over oak, poured with patience."
          line="Ember & Oak is a wood-fired restaurant built around one hearth."
        />
        <ApiUnavailable heading="Our story details are temporarily unavailable." />
      </>
    );
  }
  const story = storyData;
  const pinned = reviews.filter((r) => r.pinned && r.status === "published").slice(0, 3);
  // Backend story wins section-by-section when it has real content;
  // empty/sample-seed sections keep the labelled sample UI below.
  const timeline = story?.timeline.length
    ? story.timeline.map((t) => ({ year: t.year, title: t.title, line: t.line }))
    : TIMELINE;
  const team = story?.team.length
    ? story.team.map((t) => ({
        role: t.role || t.name,
        line: [t.name && t.role ? t.name : "", t.bio].filter(Boolean).join(" — ") ||
          "Part of the Ember & Oak team.",
      }))
    : TEAM_ROLES;
  const suppliers = story?.suppliers ?? [];
  return (
    <>
      <PageHero eyebrow="Our story" title="Cooked over oak, poured with patience."
        line={story?.intro ??
          "Ember & Oak is a wood-fired restaurant built around one hearth. No gas, no shortcuts — just fire, seasonality and a team that knows your name by the second visit."} />

      <section className="container-x py-14 sm:py-20">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <figure className="relative aspect-[4/5] overflow-hidden rounded-lg shadow-md">
            <Image src="/images/chef-portrait.webp" alt="Our head chef at the hearth, portrait" fill
              sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" preload fetchPriority="high" />
            <figcaption className="absolute inset-x-0 bottom-0 bg-secondary/80 px-5 py-3 text-sm text-on-dark">
              At the hearth — where every main course finishes.
            </figcaption>
          </figure>
          <div>
            <SectionHeading eyebrow="From the kitchen" title="Fire first, everything else follows" />
            <div className="mt-5 space-y-4 text-lg text-ink-muted">
              <p>
                Our kitchen has one heat source that matters: oak, burned down to embers.
                It asks for patience — coals are raked, rested and read like weather — and
                it gives back a flavour no dial can copy.
              </p>
              <p>
                The menu is short on purpose. What the farms bring in the morning decides
                what the hearth cooks at night, and when something runs out, it runs out.
                That honesty is the whole idea.
              </p>
              <p>
                We take bookings and orders direct, with 0% marketplace commission, so the
                people who grow and cook your food keep more of what you pay.
              </p>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/reservations">Reserve a table</ButtonLink>
              <ButtonLink href="/menu" variant="secondary">See the menu</ButtonLink>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-surface/50">
        <div className="container-x py-14 sm:py-20">
          <div className="flex flex-col items-start gap-3">
            <SectionHeading eyebrow="Sourcing" title="Close to home, on purpose" />
            {suppliers.length === 0 && <SampleBadge />}
          </div>
          {story?.sourcing && (
            <p className="mt-5 max-w-2xl text-lg text-ink-muted">{story.sourcing}</p>
          )}
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {suppliers.length
              ? suppliers.map((s) => (
                  <Card key={s.name} className="text-center">
                    <p className="font-display text-2xl font-semibold text-gold-text">{s.name}</p>
                    <p className="mt-1 text-sm text-ink-muted">
                      {[s.kind, s.distanceLabel].filter(Boolean).join(" · ")}
                    </p>
                  </Card>
                ))
              : SOURCING.map((s) => (
                  <Card key={s.label} className="text-center">
                    <p className="font-display text-4xl font-semibold text-gold-text">{s.value}</p>
                    <p className="mt-1 text-sm text-ink-muted">{s.label}</p>
                  </Card>
                ))}
          </div>
          {suppliers.length === 0 && (
            <p className="mt-4 text-sm text-ink-muted">
              Figures above are sample data for this demo — the owner replaces them with the
              restaurant&apos;s real sourcing numbers before launch.
            </p>
          )}
        </div>
      </section>

      <section className="container-x py-14 sm:py-20">
        <div className="flex flex-col items-start gap-3">
          <SectionHeading eyebrow="The road here" title="A short history" />
          <SampleBadge />
        </div>
        <ol className="mt-10 space-y-0">
          {timeline.map((t, i) => (
            <li key={t.title} className="relative grid gap-2 pb-10 pl-10 last:pb-0 sm:grid-cols-[140px_1fr] sm:gap-6">
              <span aria-hidden className="absolute left-[9px] top-2 size-3 rounded-full bg-primary ring-4 ring-background" />
              {i < timeline.length - 1 && (
                <span aria-hidden className="absolute bottom-0 left-[14px] top-6 w-px bg-line" />
              )}
              <p className="eyebrow pt-0.5">{t.year}</p>
              <div>
                <h3 className="font-display text-2xl font-semibold">{t.title}</h3>
                <p className="mt-1 max-w-2xl text-ink-muted">{t.line}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-surface/50">
        <div className="container-x py-14 sm:py-20">
          <SectionHeading eyebrow="The team" title="Roles behind the fire"
            line={story?.team.length
              ? "The people who run every service."
              : "Real names and portraits are added by the owner — these are the roles that run every service."} />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((t) => (
              <Card key={t.role}>
                <h3 className="font-display text-xl font-semibold">{t.role}</h3>
                <p className="mt-2 text-ink-muted">{t.line}</p>
              </Card>
            ))}
          </div>
          <p className="mt-6 text-ink-muted">
            Want to join them? <Link href="/careers" className="font-semibold text-gold-text underline-offset-4 hover:underline">See open roles</Link>.
          </p>
        </div>
      </section>

      <section className="container-x py-14 sm:py-20">
        <div className="flex flex-col items-start gap-3">
          <SectionHeading eyebrow="Guests say" title={ratingSummary(restaurant.averageRating, restaurant.reviewCount)} />
          <SampleBadge />
        </div>
        {!reviewsSample && pinned.length === 0 && (
          <p className="mt-4 text-ink-muted">No pinned guest reviews published yet.</p>
        )}
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {pinned.map((r) => (
            <Card key={r.id}>
              <Stars rating={r.rating} />
              <blockquote className="mt-3 text-lg">“{r.text}”</blockquote>
              <p className="mt-3 text-sm text-ink-muted">
                {r.author} · {r.source}
                {r.verifiedBooking && <> · <Badge tone="success" className="ml-1">Verified booking</Badge></>}
              </p>
            </Card>
          ))}
        </div>
        <div className="on-dark mt-12 rounded-lg bg-secondary px-6 py-10 text-center text-on-dark sm:px-10">
          <h2 className="font-display text-3xl font-semibold">Come sit by the fire</h2>
          <p className="mx-auto mt-2 max-w-xl text-on-dark/80">
            Bookings open {countLabel(restaurant.bookingWindowDays, "day")} ahead. Closed Mondays — the hearth rests too.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/reservations" size="lg">Reserve a table</ButtonLink>
            <ButtonLink href="/private-dining" variant="secondaryDark" size="lg">Private dining</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
