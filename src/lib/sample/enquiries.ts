/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { Enquiry } from "../types";

export const ENQUIRIES: Enquiry[] = [
  { id: "EO-PD-5646", type: "Private Dining", guestName: "Tom Hart", email: "tom@example.com", eventDate: "2027-01-16", guests: 14, budgetRange: "$1,000–$2,000", status: "Quoted", quoteTotal: 1680, depositDue: 420, receivedAt: "2h ago", message: "Oak Room for a work celebration, set menu B." },
  { id: "EO-CAT-9021", type: "Catering", guestName: "Ruth Adeyemi", email: "ruth@example.com", eventDate: "2027-01-24", guests: 40, budgetRange: "$2,000–$3,500", status: "New", quoteTotal: 0, depositDue: 0, receivedAt: "5h ago", message: "Office lunch, vegetarian options important." },
  { id: "EO-EVT-4470", type: "Events", guestName: "Alex Park", email: "alex@example.com", eventDate: "2027-02-02", guests: 8, budgetRange: "Under $1,000", status: "Contacted", quoteTotal: 760, depositDue: 190, receivedAt: "Yesterday", message: "Whole chef's counter for a birthday." },
  { id: "EO-PD-5650", type: "Private Dining", guestName: "Lena Moreau", email: "lena@example.com", eventDate: "2027-02-14", guests: 18, budgetRange: "$2,000–$3,500", status: "Booked", quoteTotal: 2430, depositDue: 607.5, receivedAt: "2 days ago", message: "Hearth Suite, Valentine's group dinner." },
];
