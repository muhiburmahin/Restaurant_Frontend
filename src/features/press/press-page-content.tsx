"use client";
import { Award, Download, Quote } from "lucide-react";
import { Badge, Card, SampleBadge, SectionHeading } from "@/components/ui/misc";
import { resolvePressContent } from "@/features/content/content-slots-core";
import { useContentSlots } from "@/features/content/use-content-slots";
import { MediaForm } from "@/features/press/media-form";
import { PageHero } from "@/features/public-content/shared";
import { formatDate, formatPhone, ratingSummary } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import type { BackendPress, RestaurantProfile } from "@/features/public-content/mappers";

/**
 * Public Press page. Admin content (Dashboard → Content → Press) renders
 * when saved; every empty slot keeps the honest owner-supplied placeholder.
 * Nothing here is invented — no coverage, quote or award is hard-coded.
 */
export function PressPageContent({ backendPress = null, restaurant = RESTAURANT, isSample = true }: {
  /** Configured-backend press data; wins over local content-slots. */
  backendPress?: BackendPress | null;
  restaurant?: RestaurantProfile;
  isSample?: boolean;
} = {}) {
  const localPress = resolvePressContent(useContentSlots().press);
  // Backend press data wins where present; a missing backend intro falls
  // back to the admin/default local intro instead of blanking the page.
  const press = backendPress
    ? {
        ...backendPress,
        intro: backendPress.intro ?? localPress.intro,
        hasAdminContent: backendPress.hasAdminContent || Boolean(localPress.intro),
      }
    : localPress;

  const facts: { label: string; value: string; sample?: boolean }[] = [
    { label: "Restaurant", value: restaurant.name },
    { label: "Concept", value: "Wood-fired cooking over a single oak hearth" },
    { label: "Address", value: restaurant.address, sample: isSample },
    { label: "Phone", value: restaurant.phone, sample: isSample },
    { label: "Email", value: restaurant.email, sample: isSample },
    { label: "Opened", value: press.factOpened ?? "[Opening date — owner-supplied]" },
    { label: "Seats", value: press.factSeats ?? "[Seat count — owner-supplied]" },
    { label: "Guest rating", value: ratingSummary(restaurant.averageRating, restaurant.reviewCount), sample: true },
    { label: "Private dining", value: "Hearth Suite (18 seated), Oak Room (14), full buyout (64)", sample: true },
  ];

  return (
    <>
      <PageHero eyebrow="Press & media" title="For journalists & creators"
        line={press.intro ?? "Everything verified about Ember & Oak lives here. Coverage and awards are added by the owner only when they're real — nothing on this page is invented."}>
        {!press.hasAdminContent && (
          <Badge tone="warning" className="border-transparent bg-warning text-on-status">Placeholder — owner-supplied</Badge>
        )}
      </PageHero>

      <section className="container-x py-14 sm:py-20">
        <SectionHeading eyebrow="Coverage" title="What the press has said"
          line={press.items.length
            ? "Verified coverage, added by the owner with links to the original pieces."
            : "These slots stay empty until the owner adds verified coverage with links. We would rather show nothing than a made-up quote."} />
        {press.items.length ? (
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {press.items.map((item) => (
              <article key={item.id} className="rounded-lg border border-line bg-surface/40 p-6">
                <Quote className="size-7 text-gold-text" aria-hidden />
                {item.quote && <blockquote className="mt-3 font-display text-xl">“{item.quote}”</blockquote>}
                <p className={item.quote ? "mt-2 font-semibold" : "mt-3 font-display text-xl font-semibold"}>{item.headline}</p>
                <p className="mt-2 text-sm text-ink-muted">
                  {item.outlet}{item.date ? ` · ${formatDate(item.date)}` : ""}
                  {item.url && (
                    <> · <a href={item.url} target="_blank" rel="noreferrer"
                      className="inline-flex min-h-6 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
                      Read the piece</a></>
                  )}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="rounded-lg border border-dashed border-line bg-surface/40 p-6">
                <Quote className="size-7 text-gold-text" aria-hidden />
                <p className="mt-3 font-display text-xl text-ink-muted">[Verified press quote]</p>
                <p className="mt-2 text-sm text-ink-muted">[Outlet name · date · link — owner-supplied]</p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-12">
          <SectionHeading eyebrow="Awards" title="Recognition" />
          {press.awards.length ? (
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {press.awards.map((a) => (
                <article key={a.id} className="rounded-lg border border-line bg-surface/40 p-6">
                  <Award className="size-7 text-gold-text" aria-hidden />
                  <p className="mt-3 font-display text-xl font-semibold">{a.name}</p>
                  <p className="mt-2 text-sm text-ink-muted">{a.body} · {a.year}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="rounded-lg border border-dashed border-line bg-surface/40 p-6">
                  <Award className="size-7 text-gold-text" aria-hidden />
                  <p className="mt-3 font-display text-xl text-ink-muted">[Award name]</p>
                  <p className="mt-2 text-sm text-ink-muted">[Awarding body · year — owner-supplied]</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="bg-surface/50">
        <div className="container-x grid items-start gap-10 py-14 sm:py-20 lg:grid-cols-2">
          <div>
            <div className="flex flex-col items-start gap-3">
              <SectionHeading eyebrow="Fact sheet" title="The basics, checked" />
              <SampleBadge />
            </div>
            <Card className="mt-8">
              <dl className="divide-y divide-line">
                {facts.map((f) => (
                  <div key={f.label} className="grid gap-0.5 py-3 sm:grid-cols-[160px_1fr] sm:gap-4">
                    <dt className="font-semibold">{f.label}</dt>
                    <dd className="text-ink-muted">
                      {f.value}
                      {f.sample && <SampleBadge className="ml-2 align-middle" />}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
            <div className="mt-6 rounded-lg border border-dashed border-line p-5">
              <p className="flex items-center gap-2 font-semibold">
                <Download className="size-5 text-gold-text" aria-hidden /> Press kit
              </p>
              <p className="mt-1.5 text-ink-muted">
                Logo files, approved photography and the full fact sheet are added by the
                owner before launch. Until then, ask below and we&apos;ll send what you need.
              </p>
              <button type="button" disabled aria-disabled
                className="mt-4 inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-full border-[1.5px] border-line px-5 py-2 text-sm font-semibold text-ink-muted opacity-70">
                <Download className="size-4" aria-hidden /> Download press kit — coming with owner files
              </button>
            </div>
          </div>

          <div>
            <SectionHeading eyebrow="Media contact" title="Working on a story?"
              line="Interviews, photography, fact-checks and review visits — a person replies within 2 working days." />
            {press.mediaContact ? (
              <Card className="mt-8">
                {press.mediaContact.name && <p className="font-display text-xl font-semibold">{press.mediaContact.name}</p>}
                <p className="mt-1 text-ink-muted">
                  {press.mediaContact.email && (
                    <a href={`mailto:${press.mediaContact.email}`}
                      className="inline-flex min-h-6 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
                      {press.mediaContact.email}
                    </a>
                  )}
                  {press.mediaContact.email && press.mediaContact.phone && " · "}
                  {press.mediaContact.phone && (
                    <a href={`tel:${press.mediaContact.phone.replace(/[^+\d]/g, "")}`}
                      className="inline-flex min-h-6 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
                      {formatPhone(press.mediaContact.phone)}
                    </a>
                  )}
                </p>
              </Card>
            ) : (
              <p className="mt-4 text-sm text-ink-muted">[Media contact name, email and phone — owner-supplied in Dashboard → Content.]</p>
            )}
            <div className="mt-8">
              <MediaForm />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
