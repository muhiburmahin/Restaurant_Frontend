import type { Metadata } from "next";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { pageMetadata } from "@/lib/seo";
import { PressPageContent } from "@/features/press/press-page-content";
import { getPressContent, getRestaurantProfile } from "@/features/public-content/server";

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: "Press & Media",
  description: "Press information for Ember & Oak — fact sheet, media contact, and verified coverage added by the owner.",
  path: "/press",
});

export default async function PressPage() {
  let pressRes: Awaited<ReturnType<typeof getPressContent>> | null = null;
  let restRes: Awaited<ReturnType<typeof getRestaurantProfile>> | null = null;
  try {
    [pressRes, restRes] = await Promise.all([
      getPressContent(),
      getRestaurantProfile(),
    ]);
  } catch {
    pressRes = null;
  }
  if (!pressRes || !restRes) {
    return (
      <>
        <section className="on-dark bg-secondary py-14 text-on-dark sm:py-16">
          <div className="container-x">
            <p className="eyebrow">Press &amp; Media</p>
            <h1 className="mt-2 font-display text-4xl font-semibold leading-tight sm:text-5xl">
              For journalists &amp; creators
            </h1>
          </div>
        </section>
        <ApiUnavailable heading="Press details are temporarily unavailable." />
      </>
    );
  }
  return (
    <PressPageContent backendPress={pressRes.data} restaurant={restRes.data} isSample={restRes.isSample} />
  );
}
