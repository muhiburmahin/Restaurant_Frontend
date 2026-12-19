import type { Metadata } from "next";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { pageMetadata } from "@/lib/seo";
import Image from "next/image";
import { PrivateDining } from "@/features/private-dining/private-dining";
import { getSuites } from "@/lib/api";

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: "Private Dining",
  description: "The Hearth Suite, Oak Room and full buyout at Ember & Oak — capacities, set menus, a live cost estimator and enquiry form.",
  path: "/private-dining",
});

export default async function PrivateDiningPage() {
  let suites: Awaited<ReturnType<typeof getSuites>>["data"] | null = null;
  try {
    suites = (await getSuites()).data;
  } catch {
    suites = null;
  }
  return (
    <>
      <section className="on-dark relative bg-secondary text-on-dark">
        <Image src="/images/interior-dining-wide.webp" alt="" fill preload fetchPriority="high" sizes="100vw"
          className="object-cover opacity-45" />
        <div className="container-x relative py-16 sm:py-24">
          <p className="eyebrow">Private dining</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold leading-tight sm:text-5xl">
            Your people, our fire
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-on-dark/85">
            Birthdays, work dinners and whole-room celebrations — estimate the cost live,
            then enquire. We reply within 4 working hours.
          </p>
        </div>
      </section>
      {suites ? (
        <PrivateDining suites={suites} />
      ) : (
        <ApiUnavailable heading="Private dining suites are temporarily unavailable." />
      )}
    </>
  );
}
