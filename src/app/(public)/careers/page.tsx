import type { Metadata } from "next";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { pageMetadata } from "@/lib/seo";
import { Careers } from "@/features/careers/careers";
import { PageHero } from "@/features/public-content/shared";
import { getCareerRoles } from "@/features/public-content/server";

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: "Careers",
  description: "Open roles at Ember & Oak with pay ranges up front — line cook, server and host. Apply in two minutes.",
  path: "/careers",
});

export default async function CareersPage() {
  let rolesRes: Awaited<ReturnType<typeof getCareerRoles>> | null = null;
  try {
    rolesRes = await getCareerRoles();
  } catch {
    rolesRes = null;
  }
  return (
    <>
      <PageHero eyebrow="Careers" title="Join the hearth team"
        line="Small team, real fire, staff meal every shift. Pay ranges are on every listing — no guessing games." />
      {rolesRes ? (
        <Careers roles={rolesRes.data} isSample={rolesRes.isSample} />
      ) : (
        <ApiUnavailable heading="Open roles are temporarily unavailable." />
      )}
    </>
  );
}
