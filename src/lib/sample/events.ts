/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { RestaurantEvent } from "../types";

export const EVENTS: RestaurantEvent[] = [
  { id: "e1", title: "Chef's Counter Tasting", date: "2026-12-20", time: "7:00 PM", room: "Chef's Counter", pricePerPerson: 95, capacity: 8, seatsLeft: 3, category: "Tasting", imageUrl: "/images/gallery-plating.webp", imageAlt: "Chefs plating dishes together in the kitchen", includes: "5 courses at the counter; pairing optional; service charge included.", soldOut: false },
  { id: "e2", title: "Winemaker Dinner", date: "2027-01-09", time: "6:30 PM", room: "Oak Room", pricePerPerson: 120, capacity: 14, seatsLeft: 6, category: "Tasting", imageUrl: "/images/private-oak-room.webp", imageAlt: "Oak Room candlelit banquet table", includes: "4 courses with pours; service charge included.", soldOut: false },
  { id: "e3", title: "Hearth Cooking Class", date: "2027-01-17", time: "11:00 AM", room: "Dining Room", pricePerPerson: 75, capacity: 12, seatsLeft: 0, category: "Classes", imageUrl: "/images/hero-banner-desktop.webp", imageAlt: "Chef grilling over open flame at the Ember & Oak hearth", includes: "Hands-on class + lunch of what you cook.", soldOut: true },
  { id: "e4", title: "Neighbourhood Night", date: "2027-01-21", time: "5:00 PM", room: "Hearth Bar", pricePerPerson: 0, capacity: 30, seatsLeft: 18, category: "Free", imageUrl: "/images/gallery-bar.webp", imageAlt: "The bar, bottles on shelves in low light", includes: "Free entry; pay for what you order.", soldOut: false },
];
