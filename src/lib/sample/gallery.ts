/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { GalleryImage } from "../types";

export const GALLERY: GalleryImage[] = [
  { id: "room", src: "/images/gallery-room.webp", alt: "Terrace and dining room glowing at night", category: "Room", caption: "The dining room at night" },
  { id: "plating", src: "/images/gallery-plating.webp", alt: "Chefs plating dishes together in the kitchen", category: "Kitchen", caption: "At the pass" },
  { id: "bar", src: "/images/gallery-bar.webp", alt: "The bar, bottles on shelves in low light", category: "Bar", caption: "The hearth bar" },
  { id: "hero", src: "/images/hero-banner-desktop.webp", alt: "Chef grilling over open flame at the Ember & Oak hearth", category: "Kitchen", caption: "Over open flame" },
  { id: "interior", src: "/images/interior-dining-wide.webp", alt: "Wide view of the dining room with wooden tables", category: "Room", caption: "Dining room, wide" },
  { id: "frontage", src: "/images/location-frontage.webp", alt: "Warmly lit restaurant frontage at night", category: "Room", caption: "Find the warm windows" },
  { id: "oak", src: "/images/private-oak-room.webp", alt: "Oak Room candlelit banquet table", category: "Private", caption: "Oak Room" },
  { id: "steak", src: "/images/dish-ember-steak.webp", alt: "Ember steak on a dark plate with microgreens", category: "Food", caption: "Ember steak" },
  { id: "tart", src: "/images/dish-burnt-honey-tart.webp", alt: "Burnt honey fig tart with powdered sugar", category: "Food", caption: "Burnt honey tart" },
];
