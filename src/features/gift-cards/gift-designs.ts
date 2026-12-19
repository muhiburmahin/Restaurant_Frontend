import { apiGet } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";

/**
 * Gift-card design correspondence (docs/api-contract.md,
 * backend-missing #6). The backend serves real designs from
 * GET /public/gift-cards/catalog ({ designs: [{ id, slug, name,
 * imageUrl, sortOrder, isActive }], … }) and CreateGiftCardOrderDto
 * accepts that design id. Configured mode therefore lists the
 * backend designs and sends the chosen backend id; the local sample
 * designs below are demo-only (labelled sample) and their ids are
 * never sent to a backend. If the catalog cannot be loaded, the
 * caller keeps the preview designs, says so honestly, and omits
 * designId (optional in the DTO) rather than sending a sample id.
 */
export interface GiftDesign {
  id: string;
  label: string;
  imageUrl: string;
  alt: string;
}

export const SAMPLE_GIFT_DESIGNS: GiftDesign[] = [
  { id: "hearth", label: "Hearth", imageUrl: "/images/giftcard-preview-01.webp", alt: "Ember & Oak gift card over the hearth" },
  { id: "bar", label: "Hearth Bar", imageUrl: "/images/gallery-bar.webp", alt: "The hearth bar, bottles in low light" },
  { id: "oak-room", label: "Oak Room", imageUrl: "/images/private-oak-room.webp", alt: "Oak Room candlelit banquet table" },
];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const rec = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Backend catalog payload -> wizard designs (active only, sortOrder). */
export function mapGiftCatalogDesigns(data: unknown): GiftDesign[] {
  const designs = rec(data).designs;
  if (!Array.isArray(designs)) return [];
  return designs
    .map((raw) => rec(raw))
    .filter((d) => str(d.id) && str(d.name) && d.isActive !== false)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
    .map((d, i) => ({
      id: str(d.id),
      label: str(d.name),
      // A backend design without artwork keeps a local preview image;
      // the correspondence that matters (the id sent on purchase) is
      // the backend's either way.
      imageUrl: str(d.imageUrl) || SAMPLE_GIFT_DESIGNS[i % SAMPLE_GIFT_DESIGNS.length].imageUrl,
      alt: `${str(d.name)} gift card design`,
    }));
}

export interface GiftDesignsResult {
  designs: GiftDesign[];
  /** True only when `designs` came from the backend catalog. */
  fromBackend: boolean;
  isSample: boolean;
}

/**
 * Demo mode: labelled sample designs, no fetch. Configured: real
 * catalog; failures throw (caller shows the honest preview-only note).
 * A configured catalog with zero active designs returns an empty
 * list with fromBackend=true so the caller can say designs are
 * unavailable and omit designId instead of inventing one.
 */
export async function fetchGiftDesigns(): Promise<GiftDesignsResult> {
  const { data, isSample } = await apiGet<unknown>(
    ENDPOINTS.giftCatalog,
    { designs: [] },
  );
  if (isSample) {
    return { designs: SAMPLE_GIFT_DESIGNS, fromBackend: false, isSample: true };
  }
  return { designs: mapGiftCatalogDesigns(data), fromBackend: true, isSample: false };
}

/** designId to send on purchase: only a real backend design id. */
export function giftDesignIdForSubmit(
  selectedId: string,
  backendDesignIds: readonly string[],
): string | undefined {
  return backendDesignIds.includes(selectedId) ? selectedId : undefined;
}
