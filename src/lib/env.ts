/**
 * Validated, typed environment (see .env.example). Every var is
 * optional by design: empty/unset selects the labelled demo mode,
 * so an invalid value must degrade to that same safe default rather
 * than crash the site or be passed through untyped. Literal
 * `process.env.NEXT_PUBLIC_*` accesses below are required for
 * Next.js to inline them into the browser bundle — do not refactor
 * into a dynamic lookup.
 *
 * Deliberately zod-free (QA batch 34 bundle audit): this module is
 * statically imported by the API config, which the navbar/footer
 * pull into every route's initial bundle. A zod schema here put
 * the whole ~53KB zod chunk in the initial JS of every page,
 * defeating the deliberate dynamic-import of the validation
 * schemas on home/auth/account. The hand checks below preserve
 * the previous schema semantics exactly: trim, strip trailing
 * slashes, empty/invalid -> safe default.
 */
function validUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/** Parse an optional origin env var; null when unset/empty/invalid. */
export function parseOptionalUrl(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim().replace(/\/+$/, "");
  if (trimmed === "") return null;
  return validUrl(trimmed) ? trimmed : null;
}

function parseSiteUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  return validUrl(trimmed) ? trimmed : "http://localhost:3000";
}

function parseStripePublishableKey(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return /^pk_(test|live)_[A-Za-z0-9]+$/.test(trimmed) ? trimmed : null;
}

export const env = {
  /** Backend API origin, or null in demo mode. */
  apiBaseUrl: parseOptionalUrl(process.env.NEXT_PUBLIC_API_BASE_URL),
  /** Public site URL for SEO metadata (no trailing slash). */
  siteUrl: parseSiteUrl(process.env.NEXT_PUBLIC_SITE_URL ?? ""),
  /** Stripe publishable key, or null for demo/stub payment. */
  stripePublishableKey: parseStripePublishableKey(
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || null,
  ),
} as const;

export type Env = typeof env;
