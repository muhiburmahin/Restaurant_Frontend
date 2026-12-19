/**
 * Per-intent Idempotency-Key holder.
 *
 * The backend honours `Idempotency-Key` on POST /public/orders and
 * POST /public/reservations (see docs/api-contract.md). The shared API
 * client mints a fresh key per call when none is passed, so a manual
 * retry after an ambiguous failure (timeout, dropped connection) could
 * create a duplicate order/booking. This holder fixes that at the
 * call site without touching the shared client:
 *
 * - One key per intent: `keyFor(fingerprint)` returns the SAME key
 *   while the fingerprint (cart contents / booking details) is
 *   unchanged, so retries of the same attempt replay safely.
 * - A changed fingerprint (cart edited, different slot/party) is a
 *   new intent and mints a new key.
 * - `reset()` after success clears the key, so the next order/booking
 *   never reuses the completed attempt's key.
 */
export function mintIdempotencyKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `req-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export class IdempotencyKeyHolder {
  private fingerprint: string | null = null;
  private key: string | null = null;

  constructor(private readonly mint: () => string = mintIdempotencyKey) {}

  /** Key for this intent; stable across retries until reset/change. */
  keyFor(fingerprint: string): string {
    if (this.key === null || this.fingerprint !== fingerprint) {
      this.fingerprint = fingerprint;
      this.key = this.mint();
    }
    return this.key;
  }

  /** Current key without minting (null before first use / after reset). */
  peek(): string | null {
    return this.key;
  }

  /** Forget the held key — call after a successful submit. */
  reset(): void {
    this.fingerprint = null;
    this.key = null;
  }
}
