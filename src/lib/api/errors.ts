/**
 * Normalized API error — one shape for server + browser clients.
 *
 * Backend error envelope (apps/api docs/api/README.md):
 *   { success:false, statusCode, code, errorCode, message,
 *     details?, requestId, path, timestamp }
 * Validation details: [{ field, messages[] }]; field-scoped domain
 * errors: { field, ... }; conflicts: { entity, from, to } etc.
 * The backend message is surfaced verbatim — never rewritten to a
 * vague substitute (the old 401 rewrite hid INVALID_CREDENTIALS).
 */
import { isRecord, stringField } from "@/lib/guards";

/**
 * Backend error code (SCREAMING_SNAKE, e.g. INVALID_CREDENTIALS).
 * The open `(string & {})` arm keeps unknown future codes assignable
 * while the known literals still autocomplete; client-minted codes
 * (BAD_RESPONSE / TIMEOUT / NETWORK_ERROR) are listed too.
 */
export type ApiErrorCode =
  | "API_ERROR" | "BAD_RESPONSE" | "TIMEOUT" | "NETWORK_ERROR"
  | (string & {});

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  fieldErrors?: Record<string, string>;
  requestId?: string;
  details?: unknown;
  constructor(
    status: number,
    message: string,
    code: ApiErrorCode = "API_ERROR",
    fieldErrors?: Record<string, string>,
    requestId?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.requestId = requestId;
    this.details = details;
  }
}

/**
 * Backend error envelope, narrowed field by field from `unknown` —
 * a mistyped field is dropped, never asserted into shape.
 *   { success:false, statusCode, code, errorCode, message,
 *     details?, requestId, path, timestamp }
 */
export interface ErrorEnvelope {
  message?: string;
  code?: string;
  errorCode?: string;
  requestId?: string;
  details?: unknown;
  fieldErrors?: Record<string, string>;
}

function parseFieldErrors(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [field, message] of Object.entries(value)) {
    if (typeof message === "string" && message) out[field] = message;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Extract { field: firstMessage } from backend `details`. */
export function fieldErrorsFromDetails(
  details: unknown,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  const entries: unknown[] = Array.isArray(details)
    ? details
    : isRecord(details)
      ? [details]
      : [];
  for (const entry of entries) {
    if (!isRecord(entry)) continue;
    const field = stringField(entry, "field");
    if (!field || out[field]) continue;
    const messages = entry.messages;
    if (Array.isArray(messages) && typeof messages[0] === "string") {
      out[field] = messages[0];
    } else {
      const message = stringField(entry, "message");
      if (message) out[field] = message;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

export function parseErrorEnvelope(status: number, body: unknown): ApiError {
  const envelope: ErrorEnvelope = isRecord(body)
    ? {
        message: stringField(body, "message"),
        code: stringField(body, "code"),
        errorCode: stringField(body, "errorCode"),
        requestId: stringField(body, "requestId"),
        details: body.details,
        fieldErrors: parseFieldErrors(body.fieldErrors),
      }
    : {};
  const message =
    envelope.message ||
    (status === 401
      ? "Your session has expired — please sign in again."
      : `Request failed (${status}).`);
  const code = envelope.code || envelope.errorCode || "API_ERROR";
  const fieldErrors =
    fieldErrorsFromDetails(envelope.details) ?? envelope.fieldErrors;
  return new ApiError(
    status, message, code, fieldErrors, envelope.requestId, envelope.details,
  );
}

export async function normalizeError(res: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = await res.json();
  } catch { /* non-JSON error body */ }
  return parseErrorEnvelope(res.status, body);
}

/** Network failure / timeout while a backend IS configured. */
export function networkError(cause?: unknown): ApiError {
  const timedOut =
    cause instanceof DOMException &&
    (cause.name === "TimeoutError" || cause.name === "AbortError");
  return new ApiError(
    0,
    timedOut
      ? "The server took too long to respond. Check your connection and try again."
      : "Could not reach the server. Check your connection and try again.",
    timedOut ? "TIMEOUT" : "NETWORK_ERROR",
  );
}

/** Exact user-facing message for any thrown value (never vague). */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.status >= 500 && error.requestId
      ? `${error.message} (reference ${error.requestId})`
      : error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

/**
 * Map an ApiError's fieldErrors onto a form's field names.
 * `rename` translates backend field -> form field (e.g.
 * guestName -> name). Unmapped fields keep their backend name;
 * callers merge the result into their errors state and toast
 * apiErrorMessage() so nothing is silently dropped.
 */
export function mapFieldErrors(
  error: unknown,
  rename: Record<string, string> = {},
): Record<string, string> {
  if (!(error instanceof ApiError) || !error.fieldErrors) return {};
  const out: Record<string, string> = {};
  for (const [field, message] of Object.entries(error.fieldErrors)) {
    out[rename[field] ?? field] = message;
  }
  return out;
}
