/**
 * Frontend view models (display labels, dollars) + backend enum unions.
 *
 * Backend truth is prisma/schema.prisma in the NestJS repo: money is
 * integer cents and enums are SCREAMING_SNAKE. Mappers in
 * src/lib/api/mappers.ts translate backend payloads into these view
 * models, so fields like AdminReservation.status hold display labels
 * ("Confirmed", "Pre-authorised $150"), NOT backend enum values —
 * they stay `string` until the dashboard mappers (src/features,
 * other workers) return label unions; the backend unions below are
 * the exact wire values for code that talks to the API directly.
 */

/** Integer cents on the wire (backend); never a float, never dollars. */
export type Cents = number & { readonly __brand: "Cents" };
/** Dollars in view models / forms. */
export type Dollars = number & { readonly __brand: "Dollars" };
/** ISO-8601 date ("2026-12-10") or datetime string from the backend. */
export type IsoDateString = string & { readonly __brand: "IsoDateString" };

export type DietaryTag = "VEGETARIAN" | "VEGAN" | "GLUTEN_FREE" | "SPICY";
export type Allergen = "NUTS" | "DAIRY" | "GLUTEN" | "SHELLFISH" | "EGG" | "SOY";
export type DishBadge = "NEW" | "POPULAR" | "CHEFS_PICK" | "SIGNATURE";
export type MenuItemStatus = "LIVE" | "SOLD_OUT" | "HIDDEN" | "ARCHIVED";
export type OrderType = "PICKUP" | "DELIVERY";
export type OrderStatus =
  | "NEW" | "ACCEPTED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY"
  | "DELIVERED" | "COLLECTED" | "CANCELLED";
export type PaymentStatus =
  | "UNPAID" | "PENDING" | "PAID" | "PAY_AT_PICKUP" | "DEPOSIT_HELD"
  | "DEPOSIT_FORFEITED" | "REFUNDED" | "PARTIALLY_REFUNDED" | "FAILED";
export type ReservationStatus =
  | "PENDING" | "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type ReservationSource = "DIRECT_WEB" | "PHONE" | "GOOGLE" | "WALK_IN" | "ADMIN";
export type ReviewStatus = "PENDING" | "PUBLISHED" | "FLAGGED" | "HIDDEN" | "REJECTED";
export type ReviewSource = "DIRECT_BOOKING" | "GOOGLE" | "TRIPADVISOR" | "OTHER";
export type GalleryCategory = "FOOD" | "ROOM" | "BAR" | "EVENTS";
export type EventCategory = "TASTING" | "CHEFS_TABLE" | "CLASS" | "FREE" | "SPECIAL";
export type EnquiryType =
  | "PRIVATE_DINING" | "CATERING" | "EVENT_HOSTING" | "CORPORATE_GIFT"
  | "MEDIA_PRESS" | "CONTACT";
export type EnquiryStatus =
  | "NEW" | "CONTACTED" | "QUOTED" | "BOOKED" | "LOST" | "SPAM" | "ARCHIVED";

/** Backend list payload: { items, meta } (page/limit/total, no cursor). */
export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number };
}

export interface Dish {
  id: string; slug: string; name: string; description: string;
  /** Dollars (view model); backend sends priceCents. */
  price: number; imageUrl: string | null; imageAlt: string;
  category: string; dietary: string[]; allergens: string[];
  badges: string[]; isSoldOut: boolean; orderableFor: string[];
  costPrice?: number; prepMinutes?: number;
}
export interface Category { id: string; label: string; dishCount: number }
export interface Review {
  id: string; author: string; rating: number; text: string; source: string;
  verifiedBooking: boolean; status: "pending" | "published" | "flagged" | "hidden";
  /** ISO date (yyyy-mm-dd) when known. */
  date: string; reply?: string; pinned?: boolean; dishTag?: string;
}
export interface Suite {
  id: string; name: string; imageUrl: string; imageAlt: string;
  seated: number; standing: number; hours: string; minimumSpend: number;
  roomFee: number; features: string[];
}
export interface GalleryImage { id: string; src: string; alt: string; category: string; caption: string }
export interface RestaurantEvent {
  id: string; title: string; date: string; time: string; room: string;
  pricePerPerson: number; capacity: number; seatsLeft: number; category: string;
  imageUrl: string; imageAlt: string; includes: string; soldOut: boolean;
  /** Backend ticket tiers (absent in sample data); price in dollars. */
  tiers?: { id: string; name: string; price: number; seatsLeft?: number }[];
}
export interface Slot { time: string; status: "available" | "full"; seatsLeft: number }
export interface AdminReservation {
  code: string; time: string; date: string; guestName: string; phone: string;
  partySize: number; area: string; occasion?: string; allergyNote?: string;
  status: string; depositStatus: string; source: string; depositAmount: number;
}
export interface AdminOrder {
  code: string; placedAt: string; promisedAt: string; type: string; guestName: string;
  items: { name: string; qty: number; price: number }[];
  subtotal: number; promo: number; tip: number; tax: number; giftApplied: number;
  total: number; paymentStatus: string; status: string;
}
export interface Customer {
  id: string; name: string; phone: string; email: string; visits: number;
  lifetimeSpend: number; loyaltyPoints: number; lastVisit: string;
  consentSms: boolean; consentEmail: boolean; tags: string[];
}
export interface Enquiry {
  id: string; type: string; guestName: string; email: string; eventDate: string;
  guests: number; budgetRange: string; status: string; quoteTotal: number;
  depositDue: number; receivedAt: string; message: string;
}
export interface CartItem { dishId: string; slug: string; name: string; price: number; qty: number; note?: string; imageUrl: string | null }
