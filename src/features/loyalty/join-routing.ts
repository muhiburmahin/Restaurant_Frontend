/**
 * Passwordless loyalty join has no backend endpoint: Ember Rewards
 * attaches to a registered account and the 100 welcome points land on
 * email verification (docs/api-contract.md, backend-missing #1).
 * Configured mode therefore routes to the real account flow instead
 * of posting to an invented endpoint or faking a join. Demo mode
 * keeps the labelled sample flow.
 */
export type LoyaltyJoinRoute =
  | { kind: "demo-sample" }
  | { kind: "register"; href: "/register" }
  | { kind: "account"; href: "/account" };

export function loyaltyJoinRoute(input: {
  configured: boolean;
  signedIn: boolean;
}): LoyaltyJoinRoute {
  if (!input.configured) return { kind: "demo-sample" };
  return input.signedIn
    ? { kind: "account", href: "/account" }
    : { kind: "register", href: "/register" };
}
