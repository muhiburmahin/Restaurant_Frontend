import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Careers } from "@/features/careers/careers";
import { PageHero } from "@/features/public-content/shared";
import { getCareerRoles } from "@/features/public-content/server";

export const metadata: Metadata = pageMetadata({
  title: "Careers",
  description: "Open roles at Ember & Oak with pay ranges up front — line cook, server and host. Apply in two minutes.",
  path: "/careers",
});

export default async function CareersPage() {
  const { data: roles, isSample } = await getCareerRoles();
  return (
    <>
      <PageHero eyebrow="Careers" title="Join the hearth team"
        line="Small team, real fire, staff meal every shift. Pay ranges are on every listing — no guessing games." />
      <Careers roles={roles} isSample={isSample} />
    </>
  );
}
