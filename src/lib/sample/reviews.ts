/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { Review } from "../types";

export const REVIEWS: Review[] = [
  { id: "r1", author: "Maya R.", rating: 5, text: "The ember steak alone is worth the trip. Booking direct took a minute and our table was ready on arrival.", source: "Direct booking", verifiedBooking: true, status: "published", date: "2026-12-10", pinned: true, dishTag: "Ember Steak" },
  { id: "r2", author: "Daniel K.", rating: 5, text: "Chef's counter, watching the hearth work — best seat in the house. Service paced the night perfectly.", source: "Direct booking", verifiedBooking: true, status: "published", date: "2026-12-08", pinned: true, dishTag: "Chef's Counter" },
  { id: "r3", author: "Priya S.", rating: 4, text: "Beautiful room, burnt honey tart is a must. It was busy at 8pm but the waitlist text came right on time.", source: "Google", verifiedBooking: false, status: "published", date: "2026-12-05", pinned: true, dishTag: "Burnt Honey Tart" },
  { id: "r4", author: "Tom H.", rating: 5, text: "Private dining in the Oak Room for 14 — estimator matched the final bill to the dollar.", source: "Direct booking", verifiedBooking: true, status: "published", date: "2026-11-29", dishTag: "Oak Room" },
  { id: "r5", author: "Lena M.", rating: 2, text: "Food was lovely but our mains took 40 minutes on a Friday.", source: "Google", verifiedBooking: false, status: "published", date: "2026-11-27" },
  { id: "r6", author: "Guest", rating: 5, text: "Short rib fell apart. Coming back for the tasting.", source: "Direct booking", verifiedBooking: true, status: "pending", date: "2026-12-16", dishTag: "Short Rib" },
  { id: "r7", author: "Alex P.", rating: 4, text: "Great spritz, zero proof and still felt like a proper drink.", source: "TripAdvisor", verifiedBooking: false, status: "pending", date: "2026-12-15" },
  { id: "r8", author: "Sam W.", rating: 1, text: "Spam link review awaiting moderation.", source: "Google", verifiedBooking: false, status: "flagged", date: "2026-12-14" },
];

export const REVIEW_DISTRIBUTION = [
  { stars: 5, count: 102 }, { stars: 4, count: 18 }, { stars: 3, count: 5 },
  { stars: 2, count: 2 }, { stars: 1, count: 1 },
];
