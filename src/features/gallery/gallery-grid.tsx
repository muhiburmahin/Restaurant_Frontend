"use client";
import { ImageOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilterChips } from "@/features/public-content/shared";
import type { GalleryImage } from "@/lib/types";

const ASPECTS = ["aspect-[4/3]", "aspect-[3/4]", "aspect-square", "aspect-[4/5]", "aspect-[16/10]"] as const;

export function GalleryGrid({ images }: { images: GalleryImage[] }) {
  const [category, setCategory] = useState<"All" | (string & {})>("All");
  const options = useMemo(() => {
    const counts = new Map<string, number>();
    for (const img of images) counts.set(img.category, (counts.get(img.category) ?? 0) + 1);
    return [
      { id: "All", label: "All", count: images.length },
      ...[...counts.entries()].map(([id, count]) => ({ id, label: id, count })),
    ];
  }, [images]);
  const visible = category === "All" ? images : images.filter((i) => i.category === category);

  return (
    <div>
      <FilterChips label="Filter photos by category" options={options} value={category} onChange={setCategory} />
      <p className="mt-4 text-sm text-ink-muted" role="status">
        Showing {visible.length} of {images.length} {images.length === 1 ? "photo" : "photos"}{category !== "All" ? ` in ${category}` : ""}. Tap a photo to view it full-screen.
      </p>
      {visible.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={<ImageOff className="size-10" aria-hidden />}
            title={category === "All" ? "No photos yet" : `No photos in ${category} yet`}
            line={category === "All"
              ? "Photos from the dining room and kitchen will appear here."
              : "This category is empty right now. Browse the full gallery instead."}
            action={category !== "All"
              ? <Button variant="secondary" onClick={() => setCategory("All")}>Show all photos</Button>
              : undefined}
          />
        </div>
      ) : (
        <div className="mt-6 columns-1 gap-4 sm:columns-2 lg:columns-3">
          {visible.map((img, i) => (
            <Link key={img.id} href={`/gallery/${img.id}`}
              aria-label={`View photo: ${img.caption} (${img.category})`}
              className="group relative mb-4 block break-inside-avoid overflow-hidden rounded-lg shadow-sm">
              <span className={`relative block ${ASPECTS[i % ASPECTS.length]}`}>
                <Image src={img.src} alt={img.alt} fill
                  sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
                  {...(i === 0 ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
              </span>
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-secondary/75 px-4 py-3 text-on-dark">
                <span className="font-display text-lg leading-snug">{img.caption}</span>
                <span className="shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-on-primary">{img.category}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
