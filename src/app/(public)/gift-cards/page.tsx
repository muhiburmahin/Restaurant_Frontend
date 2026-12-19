import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Image from "next/image";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { SectionHeading } from "@/components/ui/misc";
import { GiftCardWizard } from "@/features/gift-cards/gift-card-wizard";
import { BalanceCheck } from "@/features/gift-cards/balance-check";
import { CorporateGiftCards } from "@/features/gift-cards/corporate";

export const metadata: Metadata = pageMetadata({
  title: "Gift Cards",
  description: "Ember & Oak gift cards from $10 to $1,000 — email now, schedule, or print at home. Never expires, partial redemption welcome, no service fee.",
  path: "/gift-cards",
});

const TERMS = [
  {
    q: "Do gift cards expire?",
    a: "Never. Buy one today and it is still good next year — the balance simply stays on the card until it is spent.",
  },
  {
    q: "Can I spend part of a card?",
    a: "Yes. Partial redemption is fine at the table and at online checkout; whatever remains stays on the card for next time.",
  },
  {
    q: "How does delivery work?",
    a: "Email it now, schedule it for a birthday morning (restaurant local time), or print it at home and hand it over yourself. There is no service fee either way.",
  },
  {
    q: "I lost the code or PIN — now what?",
    a: `Call us on ${RESTAURANT.phone} with the buyer's email address and we will recover the card and its remaining balance.`,
  },
];

export default function GiftCardsPage() {
  return (
    <>
      <section className="on-dark relative overflow-hidden bg-secondary text-on-dark">
        <Image
          src="/images/giftcard-preview-01.webp"
          alt="Ember & Oak gift card resting by the hearth"
          fill preload fetchPriority="high" sizes="100vw" className="object-cover opacity-45"
        />
        <div className="container-x relative py-16 sm:py-20">
          <p className="eyebrow">Gift cards</p>
          <h1 className="mt-2 max-w-2xl font-display text-4xl font-semibold leading-tight sm:text-5xl">
            Give someone dinner by the fire
          </h1>
          <p className="mt-3 max-w-xl text-lg text-on-dark/85">
            $10 to $1,000, emailed in minutes or scheduled for the day. Never expires,
            no service fee, partial redemption welcome.
          </p>
        </div>
      </section>

      <section className="container-x py-12 sm:py-16">
        <GiftCardWizard />
      </section>

      <section className="container-x pb-12 sm:pb-16">
        <BalanceCheck />
      </section>

      <section className="container-x pb-12 sm:pb-16">
        <CorporateGiftCards />
      </section>

      <section className="container-x pb-16 sm:pb-20">
        <SectionHeading eyebrow="Good to know" title="Gift card terms" />
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {TERMS.map((term) => (
            <div key={term.q} className="rounded-lg border border-line bg-surface/60 p-6">
              <h3 className="font-display text-lg font-semibold">{term.q}</h3>
              <p className="mt-2 text-ink-muted">{term.a}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
