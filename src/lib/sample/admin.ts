/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { AdminOrder, AdminReservation } from "../types";

export const ADMIN_RESERVATIONS: AdminReservation[] = [
  { code: "EO-RES-7318", time: "7:00 PM", date: "Today", guestName: "Maya Rahman", phone: "(555) 010-2211", partySize: 2, area: "Dining Room", occasion: "Anniversary", status: "Confirmed", depositStatus: "Not required", source: "Direct", depositAmount: 0 },
  { code: "EO-RES-7321", time: "7:30 PM", date: "Today", guestName: "Daniel Kim", phone: "(555) 010-8842", partySize: 6, area: "Chef's Counter", allergyNote: "Shellfish", status: "Confirmed", depositStatus: "Pre-authorised $150", source: "Direct", depositAmount: 150 },
  { code: "EO-RES-7324", time: "8:00 PM", date: "Today", guestName: "Priya Shah", phone: "(555) 010-5530", partySize: 4, area: "Terrace", status: "Seated", depositStatus: "Not required", source: "Phone", depositAmount: 0 },
  { code: "EO-RES-7330", time: "8:30 PM", date: "Today", guestName: "Tom Hart", phone: "(555) 010-9017", partySize: 8, area: "Dining Room", occasion: "Birthday", status: "Pending", depositStatus: "Due $200", source: "Direct", depositAmount: 200 },
  { code: "EO-RES-7333", time: "9:00 PM", date: "Today", guestName: "Lena Moreau", phone: "(555) 010-3345", partySize: 2, area: "Hearth Bar", status: "Cancelled", depositStatus: "Released", source: "Direct", depositAmount: 0 },
];

export const ADMIN_ORDERS: AdminOrder[] = [
  { code: "EO-ORD-4102", placedAt: "6:42 PM", promisedAt: "7:15 PM", type: "Pickup", guestName: "Alex Park", items: [{ name: "Ember Steak", qty: 1, price: 46 }, { name: "Ember Potatoes", qty: 1, price: 11 }], subtotal: 57, promo: 0, tip: 8, tax: 5.06, giftApplied: 0, total: 70.06, paymentStatus: "Paid", status: "Preparing" },
  { code: "EO-ORD-4105", placedAt: "6:55 PM", promisedAt: "7:40 PM", type: "Delivery", guestName: "Sam Whitaker", items: [{ name: "Cedar Salmon", qty: 2, price: 34 }], subtotal: 68, promo: 6.8, tip: 10, tax: 5.43, giftApplied: 25, total: 51.63, paymentStatus: "Paid", status: "New" },
  { code: "EO-ORD-4101", placedAt: "6:20 PM", promisedAt: "6:55 PM", type: "Pickup", guestName: "Guest (phone)", items: [{ name: "Burnt Honey Tart", qty: 2, price: 14 }], subtotal: 28, promo: 0, tip: 0, tax: 2.49, giftApplied: 0, total: 30.49, paymentStatus: "Paid", status: "Ready" },
  { code: "EO-ORD-4098", placedAt: "5:58 PM", promisedAt: "6:40 PM", type: "Delivery", guestName: "Ruth Adeyemi", items: [{ name: "Wild Mushroom Risotto", qty: 1, price: 27 }, { name: "Grilled Greens, Lemon", qty: 1, price: 10 }], subtotal: 37, promo: 0, tip: 6, tax: 3.28, giftApplied: 0, total: 46.28, paymentStatus: "Paid", status: "Completed" },
];
