import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { Lightbox } from "@/features/gallery/lightbox";
import { getGallery } from "@/lib/api";
import { GALLERY } from "@/lib/sample/gallery";

export const revalidate = 60;

export function generateStaticParams(): { id: string }[] {
  return GALLERY.map((img) => ({ id: img.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const img = GALLERY.find((i) => i.id === id);
  if (!img) return { title: "Photo not found", robots: { index: false, follow: false } };
  return {
    title: `${img.caption} — Gallery`,
    description: img.alt,
    alternates: { canonical: `/gallery/${img.id}` },
    openGraph: { title: `${img.caption} — Gallery · Ember & Oak`, description: img.alt, url: `/gallery/${img.id}`, siteName: "Ember & Oak", type: "website", images: [{ url: img.src, alt: img.alt }] },
  };
}

export default async function GalleryPhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let images: Awaited<ReturnType<typeof getGallery>>["data"];
  try {
    images = (await getGallery()).data;
  } catch {
    return <ApiUnavailable heading="Gallery photo is temporarily unavailable." />;
  }
  const image = images.find((i) => i.id === id);
  if (!image) notFound();
  return (
    <section className="container-x py-12">
      <Link href="/gallery"
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-gold-text underline-offset-4 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to gallery
      </Link>
      <h1 className="mt-4 font-display text-3xl font-semibold">{image.caption}</h1>
      <p className="mt-1 text-ink-muted">{image.category} · {image.alt}</p>
      <Lightbox images={images} currentId={id} />
    </section>
  );
}
