/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { Suite } from "../types";

export const SUITES: Suite[] = [
  { id: "hearth-suite", name: "Hearth Suite", imageUrl: "/images/private-hearth-suite.webp", imageAlt: "Hearth Suite long candlelit table", seated: 18, standing: 30, hours: "5:00 PM – 11:00 PM", minimumSpend: 1200, roomFee: 150, features: ["Private bar", "Hearth view", "Wheelchair access"] },
  { id: "oak-room", name: "Oak Room", imageUrl: "/images/private-oak-room.webp", imageAlt: "Oak Room candlelit banquet table", seated: 14, standing: 22, hours: "5:00 PM – 11:00 PM", minimumSpend: 900, roomFee: 100, features: ["AV screen", "Dedicated server", "Wheelchair access"] },
  { id: "full-buyout", name: "Full Buyout", imageUrl: "/images/private-buyout.webp", imageAlt: "Event table setting with dried flowers", seated: 64, standing: 110, hours: "By arrangement", minimumSpend: 6000, roomFee: 500, features: ["Whole restaurant", "Private bar", "Custom menu"] },
];
