import { Lightbox } from "@/features/gallery/lightbox";
import { getGallery } from "@/lib/api";
export default async function GalleryModalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: images } = await getGallery();
  return <Lightbox images={images} currentId={id} />;
}
