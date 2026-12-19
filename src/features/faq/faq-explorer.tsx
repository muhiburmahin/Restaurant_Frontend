"use client";
import { ChevronDown, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, SampleBadge } from "@/components/ui/misc";
import type { FaqItem } from "@/features/public-content/mappers";
import { FAQS } from "@/lib/sample/faqs";
import { countLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

const EXTRA_FAQS: Array<Omit<FaqItem, "category">> = [
  { q: "How do loyalty points work?", a: "1 point per $1 when you dine in or order direct; 500 points = $25 off. Joining is free and comes with 100 welcome points. Your phone number is your card." },
  { q: "What deposit does private dining need?", a: "25% of the confirmed quote confirms your date; the balance is settled on the night. Use the estimator on the Private Dining page for a live figure." },
  { q: "How much notice do events need for dietary requirements?", a: "At least 48 hours before the event, so the kitchen can plan your courses properly. Add dietary notes when you book your seats." },
  { q: "Is there a booking fee for events?", a: "No — booking fee is $0. You pay the ticket price plus tax, and that's it." },
];

const ALL_FAQS = [...FAQS, ...EXTRA_FAQS];

export function FaqExplorer({ items, isSample = true }: {
  /** Backend FAQs when configured; omitted in demo (sample list). */
  items?: FaqItem[];
  isSample?: boolean;
} = {}) {
  const allFaqs = items ?? ALL_FAQS;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<number | null>(0);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFaqs.map((f, i) => ({ ...f, index: i }));
    return allFaqs
      .map((f, i) => ({ ...f, index: i }))
      .filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q));
  }, [query, allFaqs]);

  return (
    <div className="max-w-3xl">
      <div>
        <label htmlFor="faq-search" className="text-sm font-semibold">Search questions</label>
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input id="faq-search" name="faq-search" type="search" autoComplete="off" inputMode="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Try “deposit” or “parking”…"
            className="min-h-12 w-full rounded-input border border-line bg-surface py-3 pl-12 pr-4 text-base text-ink placeholder:text-ink-muted hover:border-gold-text focus:border-gold-text focus:outline-none" />
        </div>
      </div>
      <p className="mt-4 text-sm text-ink-muted" role="status">
        {query.trim()
          ? `${visible.length} of ${countLabel(allFaqs.length, "question")} ${visible.length === 1 ? "matches" : "match"} “${query.trim()}”.`
          : `${countLabel(allFaqs.length, "question")} — tap one to open it.`}
        {isSample && <SampleBadge className="ml-2 align-middle" />}
      </p>

      {visible.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={<SearchX className="size-10" aria-hidden />}
            title={allFaqs.length === 0
              ? "No questions published yet"
              : `No questions match “${query.trim()}”`}
            line={allFaqs.length === 0
              ? "The owner has not published FAQs yet — ask us directly and a person will answer."
              : "Try a shorter word — “deposit”, “cancel” or “points” — or ask us directly and a person will answer."}
            action={
              <span className="flex flex-wrap justify-center gap-3">
                <Button variant="secondary" onClick={() => setQuery("")}>Clear search</Button>
                <Link href="/contact"
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-7 py-3 text-[15px] font-semibold text-on-primary transition-colors hover:bg-primary-hover">
                  Contact us
                </Link>
              </span>
            } />
        </div>
      ) : (
        <div className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface/60">
          {visible.map((f) => {
            const isOpen = open === f.index;
            return (
              <div key={f.index}>
                <h3>
                  <button type="button" aria-expanded={isOpen} aria-controls={`faq-panel-${f.index}`}
                    id={`faq-button-${f.index}`}
                    onClick={() => setOpen(isOpen ? null : f.index)}
                    className="flex min-h-14 w-full items-center justify-between gap-4 px-6 py-4 text-left font-display text-lg font-semibold">
                    {f.q}
                    <ChevronDown aria-hidden
                      className={cn("size-5 shrink-0 text-gold-text transition-transform", isOpen && "rotate-180")} />
                  </button>
                </h3>
                {isOpen && (
                  <div id={`faq-panel-${f.index}`} role="region" aria-labelledby={`faq-button-${f.index}`}
                    className="px-6 pb-6 text-ink-muted">
                    {f.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
