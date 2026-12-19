import type { Metadata } from "next";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { pageMetadata } from "@/lib/seo";
import { countLabel, money } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { FaqExplorer } from "@/features/faq/faq-explorer";
import { PageHero } from "@/features/public-content/shared";
import { getFaqs, getRestaurantProfile } from "@/features/public-content/server";

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: "FAQ",
  description: "Deposits, cancellations, gift cards, parking and loyalty points at Ember & Oak — answered.",
  path: "/faq",
});

export default async function FaqPage() {
  let faqs: Awaited<ReturnType<typeof getFaqs>>["data"] | null = null;
  let isSample = false;
  let restaurant: Awaited<ReturnType<typeof getRestaurantProfile>>["data"] | null = null;
  try {
    const [faqRes, restRes] = await Promise.all([
      getFaqs(),
      getRestaurantProfile(),
    ]);
    faqs = faqRes.data;
    isSample = faqRes.isSample;
    restaurant = restRes.data;
  } catch {
    faqs = null;
  }
  if (!faqs || !restaurant) {
    return (
      <>
        <PageHero eyebrow="FAQ" title="Good questions, straight answers"
          line="Deposits, cancellations, gift cards, parking and loyalty points at Ember & Oak." />
        <ApiUnavailable heading="FAQ items are temporarily unavailable." />
      </>
    );
  }
  return (
    <>
      <PageHero eyebrow="FAQ" title="Good questions, straight answers"
        line={`Deposits are ${money(restaurant.depositPerGuest)} per guest for parties of ${restaurant.depositThreshold}+, free cancellation up to ${countLabel(restaurant.cancellationWindowHours, "hour")} ahead, bookings open ${countLabel(restaurant.bookingWindowDays, "day")} out. Everything else is below.`} />
      <section className="container-x py-12 sm:py-16">
        <FaqExplorer items={isSample ? undefined : faqs} isSample={isSample} />
        <div className="mt-12 flex flex-wrap items-center gap-4">
          <p className="text-lg">Still stuck?</p>
          <ButtonLink href="/contact" variant="secondary">Contact us</ButtonLink>
          <a href={restaurant.phoneHref}
            className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
            Call {restaurant.phone}
          </a>
        </div>
      </section>
    </>
  );
}
