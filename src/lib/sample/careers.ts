/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */

export const CAREERS = [
  { id: "j1", title: "Line Cook — Hearth", type: "Full-time", pay: "$19–$23/hr", location: "Downtown kitchen", blurb: "Work the oak hearth on dinner service. Two years on a hot line preferred; we train on fire." },
  { id: "j2", title: "Server", type: "Part-time", pay: "$16/hr + tips", location: "Dining room", blurb: "Evenings and weekends. Wine basics a plus; warmth required." },
  { id: "j3", title: "Host", type: "Part-time", pay: "$17–$19/hr", location: "Front door", blurb: "Own the book, the waitlist texts and the first hello." },
];
