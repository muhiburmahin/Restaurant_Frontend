/** Canonical sample dataset from the design handover. Demo only — always labelled "Sample data" in UI.
 * Split per domain (batch 37) so client components ship only the collection they use;
 * import directly from this module, never via a barrel. */

export const WAITLIST = [
  { position: 1, name: "Jordan Lee", partySize: 2, quotedWait: "10 min", status: "Waiting" },
  { position: 2, name: "Casey Wu", partySize: 4, quotedWait: "20 min", status: "Waiting" },
  { position: 3, name: "Robin Fox", partySize: 2, quotedWait: "25 min", status: "Notified — 10-min hold" },
];
