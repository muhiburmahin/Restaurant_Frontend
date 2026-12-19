import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { TrackOrderForm } from "@/features/orders/track-form";
import { PageHero } from "@/features/public-content/shared";

export const metadata: Metadata = pageMetadata({
  title: "Track your order or booking",
  description: "Track your Ember & Oak order, reservation or waitlist place with your code and phone number — no account needed.",
  path: "/track",
  noIndex: true,
});

export default function TrackOrderPage() {
  return (
    <>
      <PageHero eyebrow="Guest lookup" title="Where is my order or booking?"
        line="Your code and the phone number you booked or ordered with are all you need." />
      <section className="container-x py-14 sm:py-20">
        <Suspense fallback={<p role="status" className="py-8 text-center text-ink-muted">Loading guest lookup…</p>}>
          <TrackOrderForm />
        </Suspense>
      </section>
    </>
  );
}
