/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */

export const FAQS = [
  { q: "Do I need an account to book or order?", a: "No. Guest booking and ordering need only your name and phone. An account just makes rebooking and points easier." },
  { q: "When is a deposit required?", a: "Parties of 6 or more and the Chef's Counter: $25 per guest, pre-authorised (not charged) at booking. Cancel free up to 24 hours before; a no-show forfeits the deposit." },
  { q: "How far ahead can I book?", a: "Bookings open 30 days ahead. We are closed Mondays. Parties over 8 go through Private Dining so we can seat you properly." },
  { q: "What about allergies?", a: "Tell us in the allergy note when booking or ordering, and again to your server. Menu filters can exclude allergens, but always confirm with the team." },
  { q: "Do gift cards expire?", a: "Never. Partial redemption is fine and the remaining balance stays on the card." },
  { q: "Is parking available?", a: "Validated parking for 2 hours at the Hearth Lane garage, a 2-minute walk. See the Visit page for transit and accessibility details." },
  { q: "Can I change or cancel a reservation?", a: "Yes — use the modify/cancel link in your confirmation. Free cancellation up to 24 hours before your slot." },
];
