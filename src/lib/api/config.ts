/**
 * Backend configuration / demo-mode detection.
 *
 * Reconciled with the NestJS backend (apps/api): base URL is the API
 * origin (e.g. http://localhost:4000); every feature path already
 * carries the /api/v1 prefix (see endpoints.ts).
 *
 * Demo mode = NO backend configured (env var unset/empty). Only then
 * may callers receive the labelled sample fallback. When a backend
 * IS configured, real HTTP errors and network failures surface as
 * ApiError — they are never masked as sample success.
 */
import { env, parseOptionalUrl } from "@/lib/env";

/**
 * First valid absolute http(s) origin among the candidates, trailing
 * slashes stripped; null when none is set/valid (demo mode). An
 * invalid value is skipped rather than passed through, so a typo'd
 * env var degrades to labelled sample data instead of broken fetches.
 */
export function resolveApiBaseUrl(
  ...candidates: Array<string | undefined>
): string | null {
  for (const candidate of candidates) {
    const parsed = parseOptionalUrl(candidate);
    if (parsed && /^https?:\/\//.test(parsed)) return parsed;
  }
  return null;
}

/** Browser-visible API origin, or null in demo mode. */
export const API_BASE_URL: string | null = env.apiBaseUrl;

export function isBackendConfigured(): boolean {
  return API_BASE_URL !== null;
}

export function isDemoMode(): boolean {
  return API_BASE_URL === null;
}
