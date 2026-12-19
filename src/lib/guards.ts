/**
 * Runtime narrowing for untrusted values (API JSON, web storage).
 * The single place a type predicate is asserted: `isRecord` checks
 * the shape it claims, so callers never need `as Record<...>` casts.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** String field of an unknown record, or undefined when absent/mistyped. */
export function stringField(
  value: Record<string, unknown>,
  key: string,
): string | undefined {
  const field = value[key];
  return typeof field === "string" ? field : undefined;
}

/** Finite-number field of an unknown record, or undefined. */
export function numberField(
  value: Record<string, unknown>,
  key: string,
): number | undefined {
  const field = value[key];
  return typeof field === "number" && Number.isFinite(field) ? field : undefined;
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}
