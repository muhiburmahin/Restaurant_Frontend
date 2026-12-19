"use client";
import Link from "next/link";
import { Badge } from "@/components/ui/misc";
import { resolveLegalContent } from "@/features/content/content-slots-core";
import type { BackendLegal, RestaurantProfile } from "@/features/public-content/mappers";
import { useContentSlots } from "@/features/content/use-content-slots";
import { PageHero } from "@/features/public-content/shared";
import { formatDate } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";

export interface LegalSection { heading: string; body: string[] }

/**
 * Privacy/Terms shell. When the admin has saved final owner/legal-supplied
 * text in Dashboard → Content → Legal pages, that text renders verbatim
 * ("## " lines become headings, blank lines split paragraphs) with its
 * last-updated date. When the slot is empty, the honest placeholder
 * skeleton below renders — no legal copy is invented here.
 */
export function LegalPage({ eyebrow, title, line, sections, sibling, slotKey, backendLegal = null, restaurant = RESTAURANT }: {
  eyebrow: string; title: string; line: string; sections: LegalSection[];
  sibling: { href: string; label: string };
  slotKey: "privacy" | "terms";
  /** Configured-backend legal body; wins over local content-slots.
   *  Null in demo mode (local slots / placeholder skeleton). */
  backendLegal?: BackendLegal | null;
  restaurant?: RestaurantProfile;
}) {
  const localLegal = resolveLegalContent(useContentSlots()[slotKey]);
  // Backend content wins when it actually carries a body; an empty
  // backend slot falls back to admin/default local copy, never blanks it.
  const legal = backendLegal?.body.trim() ? resolveLegalContent(backendLegal) : localLegal;
  const headed = legal.sections.filter(
    (s): s is { heading: string; paragraphs: string[] } => Boolean(s.heading),
  );

  return (
    <>
      <PageHero eyebrow={eyebrow} title={title} line={line}>
        {legal.isPlaceholder && (
          <Badge tone="warning" className="border-transparent bg-warning text-on-status">Placeholder — owner/legal-supplied</Badge>
        )}
      </PageHero>
      <section className="container-x py-14 sm:py-20">
        <div className="max-w-3xl">
          {legal.isPlaceholder ? (
            <>
              <div className="rounded-lg border border-warning/50 bg-warning/10 px-5 py-4">
                <p className="font-semibold">This page is a placeholder.</p>
                <p className="mt-1 text-ink-muted">
                  The final legal text is supplied by the restaurant owner with their legal
                  adviser before launch. The section skeleton below shows what the finished
                  page will cover — nothing here is the binding policy yet.
                </p>
                <p className="mt-3 text-sm text-ink-muted">
                  Effective date: <strong className="text-ink">[date on publish]</strong> ·
                  Version: <strong className="text-ink">[version on publish]</strong>
                </p>
              </div>

              <nav aria-label="On this page" className="mt-10">
                <h2 className="eyebrow">On this page</h2>
                <ol className="mt-3 list-decimal pl-5">
                  {sections.map((s, i) => (
                    <li key={s.heading}>
                      <a href={`#section-${i + 1}`}
                        className="inline-flex min-h-11 items-center font-medium text-gold-text underline-offset-4 hover:underline">
                        {s.heading}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>

              <div className="mt-10 space-y-10">
                {sections.map((s, i) => (
                  <section key={s.heading} id={`section-${i + 1}`} className="scroll-mt-28">
                    <h2 className="font-display text-2xl font-semibold">
                      {i + 1}. {s.heading}
                    </h2>
                    {s.body.map((p) => (
                      <p key={p.slice(0, 40)} className="mt-3 leading-relaxed text-ink-muted">{p}</p>
                    ))}
                    <p className="mt-3 rounded-md border border-dashed border-line px-4 py-3 text-sm text-ink-muted">
                      [Final wording for this section — owner/legal-supplied before launch.]
                    </p>
                  </section>
                ))}
              </div>
            </>
          ) : (
            <>
              {legal.lastUpdated && (
                <p className="text-sm text-ink-muted">
                  Last updated: <strong className="text-ink">{formatDate(legal.lastUpdated)}</strong>
                </p>
              )}
              {headed.length > 1 && (
                <nav aria-label="On this page" className="mt-8">
                  <h2 className="eyebrow">On this page</h2>
                  <ol className="mt-3 list-decimal pl-5">
                    {headed.map((s) => (
                      <li key={s.heading}>
                        <a href={`#${s.heading.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                          className="inline-flex min-h-11 items-center font-medium text-gold-text underline-offset-4 hover:underline">
                          {s.heading}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}
              <div className="mt-10 space-y-10">
                {legal.sections.map((s, i) => (
                  <section key={i}
                    id={s.heading ? s.heading.toLowerCase().replace(/[^a-z0-9]+/g, "-") : undefined}
                    className="scroll-mt-28">
                    {s.heading && (
                      <h2 className="font-display text-2xl font-semibold">{s.heading}</h2>
                    )}
                    {s.paragraphs.map((p, j) => (
                      <p key={j} className="mt-3 leading-relaxed text-ink-muted">{p}</p>
                    ))}
                  </section>
                ))}
              </div>
            </>
          )}

          <div className="mt-12 border-t border-line pt-8">
            <p className="text-ink-muted">
              Questions about this page? Contact {restaurant.name} at{" "}
              <a href={`mailto:${restaurant.email}`}
                className="inline-flex min-h-6 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
                {restaurant.email}
              </a>{" "}
              or {restaurant.phone}.
            </p>
            <p className="mt-3">
              See also:{" "}
              <Link href={sibling.href}
                className="inline-flex min-h-6 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
                {sibling.label}
              </Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
