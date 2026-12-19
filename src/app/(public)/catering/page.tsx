import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Catering } from "@/features/catering/catering";
import { PageHero } from "@/features/public-content/shared";

export const metadata: Metadata = pageMetadata({
  title: "Catering",
  description: "Ember & Oak catering packages with a live per-person estimator — hearth food for offices, weddings and gatherings.",
  path: "/catering",
});

export default function CateringPage() {
  return (
    <>
      <PageHero eyebrow="Catering" title="The hearth travels"
        line="Office lunches to full-service celebrations. Estimate live, enquire in a minute, and we reply within 4 working hours." />
      <Catering />
    </>
  );
}
