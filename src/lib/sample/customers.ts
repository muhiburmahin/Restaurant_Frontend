/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */
import type { Customer } from "../types";

export const CUSTOMERS: Customer[] = [
  { id: "c1", name: "Maya Rahman", phone: "(555) 010-2211", email: "maya@example.com", visits: 9, lifetimeSpend: 1240, loyaltyPoints: 717, lastVisit: "2026-12-10", consentSms: true, consentEmail: true, tags: ["Regular", "Anniversary"] },
  { id: "c2", name: "Daniel Kim", phone: "(555) 010-8842", email: "daniel@example.com", visits: 5, lifetimeSpend: 860, loyaltyPoints: 430, lastVisit: "2026-12-08", consentSms: true, consentEmail: false, tags: ["Chef's Counter"] },
  { id: "c3", name: "Priya Shah", phone: "(555) 010-5530", email: "priya@example.com", visits: 3, lifetimeSpend: 410, loyaltyPoints: 205, lastVisit: "2026-12-05", consentSms: false, consentEmail: true, tags: [] },
  { id: "c4", name: "Tom Hart", phone: "(555) 010-9017", email: "tom@example.com", visits: 2, lifetimeSpend: 980, loyaltyPoints: 490, lastVisit: "2026-11-29", consentSms: true, consentEmail: true, tags: ["Private dining"] },
];
