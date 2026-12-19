/** Restaurant profile constants used site-wide (navbar/footer/forms).
 * Kept separate from lib/sample/* so client components importing only
 * this profile do not pull the whole sample dataset into their bundle.
 * Values mirror the design handover; backend site-settings will replace them. */
export interface OpeningHours {
  day: string; venue: string; kitchen: string; quiet?: boolean;
}

export const RESTAURANT: {
  name: string; tagline: string; phone: string; phoneHref: string;
  email: string; address: string; walkInWaitMinutes: number;
  kitchenCloseTime: string; averageRating: number; reviewCount: number;
  loyaltyPoints: number; taxRate: number; tipPresets: number[];
  depositPerGuest: number; depositThreshold: number;
  cancellationWindowHours: number; bookingWindowDays: number;
  maxOnlinePartySize: number; commissionRate: number; cardFeeRate: number;
  directOrdersToday: number; directRevenueToday: number;
  hours: OpeningHours[]; areas: string[];
} = {
  name: "Ember & Oak",
  tagline: "Wood-fired cooking, poured with patience.",
  phone: "(555) 014-2900",
  phoneHref: "tel:+15550142900",
  email: "hello@emberandoak.example",
  address: "128 Hearth Lane, Downtown",
  walkInWaitMinutes: 25,
  kitchenCloseTime: "10:30 PM",
  averageRating: 4.7,
  reviewCount: 128,
  loyaltyPoints: 717,
  taxRate: 0.08875,
  /** Checkout tip presets (%); Settings edits the same list. None pre-selected. */
  tipPresets: [10, 15, 20],
  depositPerGuest: 25,
  depositThreshold: 6,
  cancellationWindowHours: 24,
  bookingWindowDays: 30,
  maxOnlinePartySize: 8,
  commissionRate: 0.25,
  cardFeeRate: 0.029,
  directOrdersToday: 14,
  directRevenueToday: 612.4,
  hours: [
    { day: "Monday", venue: "Closed", kitchen: "Closed" },
    { day: "Tuesday", venue: "5:00 PM – 11:00 PM", kitchen: "5:00 PM – 10:30 PM" },
    { day: "Wednesday", venue: "5:00 PM – 11:00 PM", kitchen: "5:00 PM – 10:30 PM" },
    { day: "Thursday", venue: "5:00 PM – 11:00 PM", kitchen: "5:00 PM – 10:30 PM" },
    { day: "Friday", venue: "5:00 PM – 12:00 AM", kitchen: "5:00 PM – 11:00 PM" },
    { day: "Saturday", venue: "11:00 AM – 12:00 AM", kitchen: "11:00 AM – 11:00 PM" },
    { quiet: true, day: "Sunday", venue: "11:00 AM – 10:00 PM", kitchen: "11:00 AM – 9:30 PM" },
  ],
  areas: ["Dining Room", "Chef's Counter", "Hearth Bar", "Terrace"],
};
