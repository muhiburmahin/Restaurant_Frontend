/**
 * "Credits cover the total" checkout (docs/api-contract.md,
 * backend-missing #5). The backend paymentMethod enum is only
 * CARD | PAY_AT_PICKUP, and PAY_AT_PICKUP is rejected for DELIVERY
 * orders. But order creation marks totalCents === 0 orders PAID and
 * only creates a card intent when paymentMethod is CARD *and* the
 * server-priced total is > 0 (orders-checkout.commands.ts). So in
 * configured mode a zero-total (gift/loyalty credits cover it) order
 * is sent as CARD: no intent is created, nothing is charged, and the
 * backend itself records it PAID — for pickup and delivery alike.
 * Demo mode keeps the previous labelled sample behaviour.
 */
export function orderPaymentMethod(input: {
  configured: boolean;
  /** Server-quoted total still to pay, in dollars (demo: sample maths). */
  totalDollars: number;
}): "CARD" | "PAY_AT_PICKUP" {
  if (input.totalDollars > 0) return "CARD";
  return input.configured ? "CARD" : "PAY_AT_PICKUP";
}

/**
 * After a credits-cover submit, the server re-prices: if its total is
 * no longer zero (gift balance/points changed mid-checkout) the order
 * is NOT paid and must never render the paid confirmation. The caller
 * surfaces an honest call-to-pay message and keeps the idempotency
 * key so a retry replays the same order.
 */
export function creditsCoverOutcome(input: {
  isSample: boolean;
  quotedTotalDollars: number;
  responseTotalCents: number | undefined;
}): "confirm" | "unpaid-repriced" {
  if (input.isSample || input.quotedTotalDollars > 0) return "confirm";
  return (input.responseTotalCents ?? 0) > 0 ? "unpaid-repriced" : "confirm";
}
