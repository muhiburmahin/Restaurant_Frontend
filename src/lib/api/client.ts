import { API_BASE_URL, isBackendConfigured } from "./config";
import { ENDPOINTS, isIdempotentPath } from "./endpoints";
import { ApiError, networkError, normalizeError } from "./errors";
import { mapMenuTree, unwrapEnvelope } from "./mappers";
import {
  accessToken, clearAuthSession, parseAuthSession, parseAuthTokens,
  parseAuthUser, readAuthSession, saveAuthSession, saveAuthTokens,
  type AuthSession, type AuthUser,
} from "@/lib/auth/session";
import type { Dish } from "@/lib/types";

export { API_BASE_URL, isBackendConfigured };
export { apiErrorMessage, mapFieldErrors } from "./errors";

/**
 * Browser API client — reconciled with the NestJS backend.
 *
 * - Base URL from NEXT_PUBLIC_API_BASE_URL; paths carry /api/v1.
 * - Success envelope { success, data, requestId } is unwrapped.
 * - Auth is Bearer JWT (no cookies): the access token is attached
 *   to mutations and authenticated reads, never to public GETs
 *   (attaching it would bypass the backend public cache).
 * - A 401 on an authenticated call triggers ONE serialised refresh
 *   (rotation: parallel refreshes look like token theft) and one
 *   retry; refresh failure clears the session and surfaces the 401.
 * - DEMO MODE (no backend configured): labelled sample fallback.
 *   BACKEND CONFIGURED: every failure — 400/401/403/409/429/5xx,
 *   timeout, network — throws ApiError with the backend's exact
 *   message and fieldErrors. Sample success is never faked.
 */
export interface ApiResult<T> { data: T; isSample: boolean }

export interface ApiRequestOptions {
  /** Attach Bearer token even for GET (default: mutations only). */
  auth?: boolean;
  /** Explicit Idempotency-Key; auto-minted for idempotent paths. */
  idempotencyKey?: string;
  timeoutMs?: number;
}

const AUTH_PATHS = new Set<string>([
  ENDPOINTS.authLogin, ENDPOINTS.authRegister, ENDPOINTS.authRefresh,
  ENDPOINTS.authForgotPassword, ENDPOINTS.authResetPassword,
  ENDPOINTS.authVerifyEmail,
]);

let refreshInFlight: Promise<boolean> | null = null;

/** Serialised refresh; true when a fresh token pair was stored. */
export function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const session = readAuthSession();
    if (!session || !API_BASE_URL) return false;
    try {
      const res = await fetch(`${API_BASE_URL}${ENDPOINTS.authRefresh}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refreshToken: session.tokens.refreshToken }),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        clearAuthSession();
        return false;
      }
      const body: unknown = await res.json();
      const tokens = parseAuthTokens(unwrapEnvelope(body));
      if (!tokens) {
        clearAuthSession();
        return false;
      }
      saveAuthTokens(tokens);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function rawRequest(
  method: HttpMethod,
  path: string,
  body: unknown,
  opts: ApiRequestOptions,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const wantsAuth = opts.auth ?? method !== "GET";
  const token = wantsAuth && !AUTH_PATHS.has(path) ? accessToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method === "POST" && (opts.idempotencyKey || isIdempotentPath(path))) {
    headers["Idempotency-Key"] =
      opts.idempotencyKey ??
      (typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `req-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  }
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 6000),
    });
  } catch (cause) {
    throw networkError(cause);
  }
}

export async function apiRequest<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  fallback: T,
  opts: ApiRequestOptions = {},
): Promise<ApiResult<T>> {
  if (!API_BASE_URL) return { data: fallback, isSample: true };

  let res = await rawRequest(method, path, body, opts);
  if (
    res.status === 401 &&
    !AUTH_PATHS.has(path) &&
    readAuthSession() &&
    (await refreshSession())
  ) {
    res = await rawRequest(method, path, body, opts);
  }
  if (!res.ok) throw await normalizeError(res);
  if (res.status === 204) return { data: fallback, isSample: false };
  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch {
    throw new ApiError(res.status, "The server returned an unreadable response.", "BAD_RESPONSE");
  }
  return { data: unwrapEnvelope<T>(parsed), isSample: false };
}

export function apiPost<T>(
  path: string, body: unknown, fallback: T, opts?: ApiRequestOptions,
): Promise<ApiResult<T>> {
  return apiRequest("POST", path, body, fallback, opts);
}

export function apiPut<T>(
  path: string, body: unknown, fallback: T, opts?: ApiRequestOptions,
): Promise<ApiResult<T>> {
  return apiRequest("PUT", path, body, fallback, opts);
}

export function apiGet<T>(
  path: string, fallback: T, opts?: ApiRequestOptions,
): Promise<ApiResult<T>> {
  return apiRequest("GET", path, undefined, fallback, opts);
}

/* ------------------------------ auth flows ----------------------------- */

const DEMO_SESSION: AuthSession = {
  user: {
    id: "demo", email: "", phone: null, firstName: "Demo", lastName: null,
    role: "CUSTOMER", roles: ["CUSTOMER"], permissions: [],
    status: "ACTIVE", emailVerified: true, createdAt: "",
  },
  tokens: { accessToken: "", refreshToken: "", tokenType: "Bearer", expiresIn: "" },
};

/**
 * Validate a real auth response before trusting/storing it; a
 * malformed payload is a BAD_RESPONSE, never a half-saved session.
 * Demo mode passes the labelled sample session through untouched.
 */
function finishAuth(result: ApiResult<unknown>): ApiResult<AuthSession> {
  if (result.isSample) return { data: DEMO_SESSION, isSample: true };
  const session = parseAuthSession(result.data);
  if (!session) {
    throw new ApiError(200, "The server returned an unreadable response.", "BAD_RESPONSE");
  }
  saveAuthSession(session);
  return { data: session, isSample: false };
}

/** Login; stores the token pair on real success. Throws on failure. */
export async function login(
  email: string, password: string,
): Promise<ApiResult<AuthSession>> {
  const result = await apiPost<unknown>(
    ENDPOINTS.authLogin, { email, password }, DEMO_SESSION,
  );
  return finishAuth(result);
}

/** Register (firstName/lastName/phone; consent is not a backend field). */
export async function register(input: {
  firstName: string; lastName?: string; email: string;
  phone?: string; password: string;
}): Promise<ApiResult<AuthSession>> {
  const result = await apiPost<unknown>(
    ENDPOINTS.authRegister, input, DEMO_SESSION,
  );
  return finishAuth(result);
}

/** Current account; null in demo mode or when signed out. Throws on 401 after refresh fails only when a session existed. */
export async function fetchMe(): Promise<AuthUser | null> {
  if (!API_BASE_URL || !readAuthSession()) return null;
  const { data } = await apiGet<unknown>(ENDPOINTS.authMe, null, { auth: true });
  if (data === null) return null;
  const parsed = parseAuthUser(data);
  if (!parsed) {
    throw new ApiError(200, "The server returned an unreadable response.", "BAD_RESPONSE");
  }
  return parsed;
}

/** Logout: revoke refresh session server-side, always clear locally. */
export async function logout(): Promise<void> {
  const session = readAuthSession();
  try {
    if (API_BASE_URL && session) {
      await apiPost(
        ENDPOINTS.authLogout,
        { refreshToken: session.tokens.refreshToken },
        { ok: true },
        { auth: true },
      );
    }
  } catch {
    // Access token may already be expired; local clear still applies
    // (backend guide: always clear local tokens regardless).
  } finally {
    clearAuthSession();
  }
}

/* ------------------------------- menu ---------------------------------- */

/**
 * Menu refresh for the browser. Demo mode returns sample dishes;
 * with a backend configured, failures throw so TanStack Query keeps
 * the SSR dishes and records the error instead of silently swapping
 * in sample data.
 */
export async function fetchMenuItems(): Promise<Dish[]> {
  if (!API_BASE_URL) {
    const { DISHES } = await import("@/lib/sample/menu");
    return DISHES;
  }
  const { data } = await apiGet<unknown>(ENDPOINTS.menu, null, { timeoutMs: 4000 });
  return mapMenuTree(data).dishes;
}
