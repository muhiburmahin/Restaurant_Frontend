import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ButtonLink } from "@/components/ui/button";
import { SampleBadge } from "@/components/ui/misc";
import { GalleryGrid } from "@/features/gallery/gallery-grid";
import { PageHero } from "@/features/public-content/shared";
import { getGallery } from "@/lib/api";

export const metadata: Metadata = pageMetadata({
  title: "Gallery",
  description: "The room, the kitchen, the bar and the food at Ember & Oak — in photographs.",
  path: "/gallery",
});

export default async function GalleryPage({
  searchParams,
}: { searchParams: Promise<{ pages?: string | string[] }> }) {
  const rawPages = (await searchParams).pages;
  const pages = Math.min(20, Math.max(1,
    Number(Array.isArray(rawPages) ? rawPages[0] : rawPages) || 1));
  const { data: images, isSample, total } = await getGallery(pages);
  const shownTotal = total ?? images.length;
  return (
    <>
      <PageHero eyebrow="Gallery" title="Warm light, open flame"
        line="A look inside Ember & Oak — the dining room at night, the pass in full swing, and the dishes that built our name.">
        {isSample && <SampleBadge />}
      </PageHero>
      <section className="container-x py-12 sm:py-16">
        <GalleryGrid images={images} />
        {!isSample && shownTotal > images.length && (
          <div className="mt-10 text-center">
            <p id="gallery-count" role="status" className="text-sm text-ink-muted">
              Showing {images.length} of {shownTotal} {shownTotal === 1 ? "photo" : "photos"}.
            </p>
            <ButtonLink href={`/gallery?pages=${pages + 1}#gallery-count`}
              variant="secondary" size="sm" className="mt-3 min-h-11">
              Load more photos
            </ButtonLink>
          </div>
        )}
      </section>
    </>
  );
}
