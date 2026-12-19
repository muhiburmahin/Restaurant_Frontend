/**
 * Server-side API surface. Client components must import from
 * "@/lib/api/client" so server-only code never enters the browser bundle.
 */
export * from "./server";
export { ENDPOINTS } from "./endpoints";
export { ApiError, apiErrorMessage, mapFieldErrors } from "./errors";
export { isBackendConfigured, isDemoMode } from "./config";
