import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Coins, Gift, HandCoins, Sparkles } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, SampleBadge, SectionHeading } from "@/components/ui/misc";
import { LoyaltyJoinForm } from "@/features/loyalty/join-form";
import { PageHero } from "@/features/public-content/shared";
import { formatNumber, formatPoints, moneyExact } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";

export const metadata: Metadata = pageMetadata({
  title: "Loyalty — Ember Rewards",
  description: "Earn 1 point per $1 at Ember & Oak. 500 points = $25 off. Join free and get 100 welcome points.",
  path: "/loyalty",
});

const points = RESTAURANT.loyaltyPoints; // 717 sample
const value = (points / 500) * 25;
const toNextReward = 500 - (points % 500);
const progress = ((points % 500) / 500) * 100;

const TIERS = [
  { name: "Ember", need: "Join free", perks: ["1 point per $1", "100 welcome points", "Birthday dessert on us"] },
  { name: "Oak", need: "1,000 points in a year", perks: ["Everything in Ember", "Priority waitlist", "First taste of new menus"] },
  { name: "Hearth", need: "2,500 points in a year", perks: ["Everything in Oak", "Chef's Counter priority booking", "Annual winemaker dinner invite"] },
];

const HOW = [
  { icon: Coins, title: "Earn", line: "1 point for every $1 you spend dining in, ordering direct or buying gift cards. Points land the same night." },
  { icon: HandCoins, title: "Redeem", line: "500 points = $25 off your bill. Use points alongside a gift card — promo first, then gift card, then points." },
  { icon: Sparkles, title: "Keep", line: "Points stay valid for 24 months from your last visit. We'll remind you before any expire." },
];

const MINI_FAQS = [
  { q: "Do I need the app to earn points?", a: "No. Your phone number is your card — give it when booking, ordering or paying and points land automatically." },
  { q: "Can I earn points on marketplace orders?", a: "Points are for direct orders and dining in — that's how we can afford them. Ordering direct also means 0% marketplace commission." },
  { q: "Can I share points with family?", a: "Points belong to one phone number, but you can spend them on anyone at your table." },
];

export default function LoyaltyPage() {
  return (
    <>
      <PageHero eyebrow="Ember Rewards" title="Every dollar earns its keep"
        line="1 point per $1. 500 points = $25 off. Join free today and start with 100 welcome points." />

      <section className="container-x py-14 sm:py-20">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div>
            <div className="on-dark rounded-lg bg-secondary p-7 text-on-dark shadow-lg sm:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="eyebrow">Member balance</p>
                <SampleBadge onDark />
              </div>
              <p className="mt-4 font-display text-6xl font-semibold">
                {formatNumber(points)}<span className="text-2xl font-normal text-on-dark/70"> pts</span>
              </p>
              <p className="mt-1 text-on-dark/80">Worth {moneyExact(value)} off your next bill</p>
              <div className="mt-6">
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-on-dark/80">
                  <span>{formatPoints(points % 500)} toward your next $25</span>
                  <span className="shrink-0">{formatPoints(toNextReward)} to go</span>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-secondary-soft" role="progressbar"
                  aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}
                  aria-label={`Progress to next $25 reward: ${formatNumber(points % 500)} of 500 points`}>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <p className="mt-5 flex items-center gap-2 text-sm text-on-dark/70">
                <Gift className="size-4 shrink-0" aria-hidden />
                Sample member card — your real balance appears here after joining.
              </p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {HOW.map((h) => (
                <Card key={h.title}>
                  <h.icon className="size-7 text-gold-text" aria-hidden />
                  <h3 className="mt-2 font-display text-xl font-semibold">{h.title}</h3>
                  <p className="mt-1 text-[15px] text-ink-muted">{h.line}</p>
                </Card>
              ))}
            </div>
          </div>

          <div>
            <SectionHeading eyebrow="Join free" title="Start with 100 points"
              line="Thirty seconds, no card to carry. Your phone number does everything." />
            <div className="mt-8">
              <LoyaltyJoinForm />
            </div>
          </div>
        </div>
      </section>

      <section className="bg-surface/50">
        <div className="container-x py-14 sm:py-20">
          <div className="flex flex-col items-start gap-3">
            <SectionHeading eyebrow="Tiers" title="The more you gather, the warmer it gets" />
            <SampleBadge />
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {TIERS.map((t, i) => (
              <Card key={t.name} className={i === 1 ? "border-gold-text ring-1 ring-gold-text" : undefined}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-2xl font-semibold">{t.name}</h3>
                  {i === 1 && <Badge tone="gold">Most members</Badge>}
                </div>
                <p className="mt-1 font-semibold text-gold-text">{t.need}</p>
                <ul className="mt-4 list-disc space-y-1.5 pl-5 text-ink-muted">
                  {t.perks.map((p) => <li key={p}>{p}</li>)}
                </ul>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="container-x py-14 sm:py-20">
        <SectionHeading eyebrow="Questions" title="Rewards, answered" />
        <div className="mt-8 max-w-3xl divide-y divide-line rounded-lg border border-line bg-surface/60">
          {MINI_FAQS.map((f) => (
            <details key={f.q} className="group px-6">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-lg font-semibold [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden className="text-gold-text transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="pb-5 text-ink-muted">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/reservations">Book and earn</ButtonLink>
          <ButtonLink href="/faq" variant="secondary">All FAQs</ButtonLink>
        </div>
      </section>
    </>
  );
}
