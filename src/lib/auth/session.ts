/**
 * Auth session storage — reconciled with the backend.
 *
 * The NestJS backend is Bearer-token only (NO cookies anywhere):
 * login/register return { user, tokens: { accessToken, refreshToken,
 * tokenType: "Bearer", expiresIn } }, refresh rotates the pair, and
 * logout revokes the refresh session. There is no httpOnly cookie
 * for the frontend to rely on, so tokens must live client-side.
 *
 * Storage choice (coordinator decision, see docs/api-contract.md):
 * sessionStorage — survives page navigation/reload in the tab,
 * cleared when the tab closes, narrower exposure than localStorage.
 * Access token is also cached in memory. A stolen refresh token is
 * a session, so never log tokens or put them in URLs/analytics.
 */
import { isRecord } from "@/lib/guards";

/**
 * Backend enums (prisma/schema.prisma `Role` / `UserStatus`) as unions —
 * never bare `string`, so a renamed/unknown role fails validation here
 * instead of leaking into role checks downstream.
 */
export const AUTH_ROLES = [
  "OWNER", "ADMIN", "MANAGER", "HOST", "KITCHEN", "STAFF", "CUSTOMER",
] as const;
export type AuthRole = (typeof AUTH_ROLES)[number];

export const AUTH_USER_STATUSES = ["ACTIVE", "INVITED", "DEACTIVATED"] as const;
export type AuthUserStatus = (typeof AUTH_USER_STATUSES)[number];

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  firstName: string;
  lastName: string | null;
  role: AuthRole;
  roles: AuthRole[];
  permissions: string[];
  status: AuthUserStatus;
  emailVerified: boolean;
  /** ISO-8601 timestamp string from the backend. */
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  /** Backend duration label (e.g. "15m"); numeric seconds normalised. */
  expiresIn: string;
}

export interface AuthSession {
  user: AuthUser;
  tokens: AuthTokens;
}

/**
 * Auth payloads are validated, not asserted: login/register/refresh
 * responses and the stored session all pass through these parsers.
 * Non-critical profile fields carry defaults so an older stored
 * session (or a backend field addition/removal) still restores as
 * long as the token pair — the actual credential — is intact, which
 * preserves the previous restore behaviour.
 *
 * Deliberately zod-free (QA batch 34 bundle audit): this module is
 * statically imported by the browser API client, which the
 * navbar/footer pull into every route's initial bundle. Zod
 * schemas here put the whole ~53KB zod chunk in the initial JS of
 * every page, defeating the deliberate dynamic-import of the
 * validation schemas on home/auth/account. The parsers below
 * preserve the previous schemas' catch/default semantics field by
 * field; tests/bundle-audit.test.ts pins them against the zod
 * schemas, which live on in the validation layer for forms.
 */
function stringOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}
function nullableStringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
function isAuthRole(value: unknown): value is AuthRole {
  return typeof value === "string" && (AUTH_ROLES as readonly string[]).includes(value);
}
function isAuthUserStatus(value: unknown): value is AuthUserStatus {
  return (
    typeof value === "string" &&
    (AUTH_USER_STATUSES as readonly string[]).includes(value)
  );
}

/** Parse an untrusted user payload; null when it is not an object. */
export function parseAuthUser(value: unknown): AuthUser | null {
  if (!isRecord(value)) return null;
  return {
    id: stringOr(value.id, ""),
    email: stringOr(value.email, ""),
    phone: nullableStringOrNull(value.phone),
    firstName: stringOr(value.firstName, ""),
    lastName: nullableStringOrNull(value.lastName),
    role: isAuthRole(value.role) ? value.role : "CUSTOMER",
    roles:
      Array.isArray(value.roles) && value.roles.every(isAuthRole)
        ? [...value.roles]
        : [],
    permissions:
      Array.isArray(value.permissions) &&
      value.permissions.every((p): p is string => typeof p === "string")
        ? [...value.permissions]
        : [],
    status: isAuthUserStatus(value.status) ? value.status : "ACTIVE",
    emailVerified: typeof value.emailVerified === "boolean" ? value.emailVerified : false,
    createdAt: stringOr(value.createdAt, ""),
  };
}

/** Parse an untrusted token pair; null unless both tokens are present. */
export function parseAuthTokens(value: unknown): AuthTokens | null {
  if (!isRecord(value)) return null;
  const { accessToken, refreshToken, expiresIn } = value;
  if (typeof accessToken !== "string" || accessToken.length < 1) return null;
  if (typeof refreshToken !== "string" || refreshToken.length < 1) return null;
  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    expiresIn:
      typeof expiresIn === "string" || typeof expiresIn === "number"
        ? String(expiresIn)
        : "",
  };
}

/** Parse an untrusted auth payload; null when the shape is unusable. */
export function parseAuthSession(value: unknown): AuthSession | null {
  if (!isRecord(value)) return null;
  const tokens = parseAuthTokens(value.tokens);
  if (!tokens) return null;
  // Missing user defaults to an empty profile (previous schema
  // behaviour); a present-but-non-object user is unusable.
  const user = value.user === undefined ? parseAuthUser({}) : parseAuthUser(value.user);
  if (!user) return null;
  return { user, tokens };
}

const KEY = "ember-oak-auth-session";
let memory: AuthSession | null = null;

export function saveAuthSession(session: AuthSession): void {
  memory = session;
  try { sessionStorage.setItem(KEY, JSON.stringify(session)); } catch { /* ignore */ }
}

export function readAuthSession(): AuthSession | null {
  if (memory) return memory;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const stored: unknown = JSON.parse(raw);
    const parsed = parseAuthSession(stored);
    if (!parsed) return null;
    memory = parsed;
    return parsed;
  } catch {
    return null;
  }
}

/** Replace tokens after refresh rotation, keeping the user. */
export function saveAuthTokens(tokens: AuthTokens): void {
  const current = readAuthSession();
  if (current) saveAuthSession({ user: current.user, tokens });
}

export function clearAuthSession(): void {
  memory = null;
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}

export function accessToken(): string | null {
  return readAuthSession()?.tokens.accessToken ?? null;
}

/* Demo-session helpers kept for the labelled sample UI. */
export interface DemoSession {
  name: string;
  email: string;
  role: "guest" | "customer" | "staff" | "owner";
}
const DEMO_KEY = "ember-oak-demo-session";
export function saveDemoSession(session: DemoSession): void {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(session)); } catch { /* ignore */ }
}
export function readDemoSession(): DemoSession | null {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (!raw) return null;
    const stored: unknown = JSON.parse(raw);
    if (!isRecord(stored)) return null;
    const { name, email, role } = stored;
    if (typeof name !== "string" || typeof email !== "string") return null;
    if (role !== "guest" && role !== "customer" && role !== "staff" && role !== "owner") {
      return null;
    }
    return { name, email, role };
  } catch { return null; }
}
export function clearDemoSession(): void {
  try { localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
}
