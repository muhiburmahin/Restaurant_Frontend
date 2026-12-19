import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ButtonLink } from "@/components/ui/button";
import { SampleBadge } from "@/components/ui/misc";
import { EventsBoard } from "@/features/events/events-board";
import { PageHero } from "@/features/public-content/shared";
import { getEvents } from "@/lib/api";

export const metadata: Metadata = pageMetadata({
  title: "Events",
  description: "Chef's counter tastings, winemaker dinners, hearth cooking classes and neighbourhood nights at Ember & Oak.",
  path: "/events",
});

export default async function EventsPage({
  searchParams,
}: { searchParams: Promise<{ pages?: string | string[] }> }) {
  const rawPages = (await searchParams).pages;
  const pages = Math.min(20, Math.max(1,
    Number(Array.isArray(rawPages) ? rawPages[0] : rawPages) || 1));
  const { data: events, isSample, total } = await getEvents(pages);
  const shownTotal = total ?? events.length;
  return (
    <>
      <PageHero eyebrow="Events" title="Nights worth planning around"
        line="Tastings at the counter, classes at the hearth, and free neighbourhood nights. Book direct — no booking fee, ever.">
        {isSample && <SampleBadge />}
      </PageHero>
      <section className="container-x py-12 sm:py-16">
        <EventsBoard events={events} />
        {!isSample && shownTotal > events.length && (
          <div className="mt-10 text-center">
            <p id="events-count" role="status" className="text-sm text-ink-muted">
              Showing {events.length} of {shownTotal} {shownTotal === 1 ? "event" : "events"}.
            </p>
            <ButtonLink href={`/events?pages=${pages + 1}#events-count`}
              variant="secondary" size="sm" className="mt-3 min-h-11">
              Load more events
            </ButtonLink>
          </div>
        )}
      </section>
    </>
  );
}
