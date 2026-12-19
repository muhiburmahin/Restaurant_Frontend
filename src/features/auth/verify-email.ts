import { apiPost, isBackendConfigured } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { readAuthSession } from "@/lib/auth/session";

/**
 * Email verification (docs/api-contract.md, backend-missing #2): the
 * backend is link-token only — POST /auth/verify-email { token },
 * token from the emailed /verify-email?token=… link (24h, single
 * use). There is no 6-digit code endpoint, so configured mode never
 * accepts a code; the 6-digit field exists only in the labelled
 * demo. Resend is POST /auth/resend-verification, Bearer-authenticated
 * with no body: the signed-in account determines the address, so a
 * signed-out resend cannot work and must say so with the sign-in
 * alternative instead of firing a doomed request.
 */
export function demoCodeError(code: string): string | undefined {
  const trimmed = code.trim();
  if (!trimmed) return "Enter the 6-digit code from the email we sent you.";
  if (/\D/.test(trimmed)) return "The code is numbers only — remove any letters or spaces and enter the 6 digits.";
  if (trimmed.length < 6) return `That code is ${trimmed.length} digit${trimmed.length === 1 ? "" : "s"} — the code we sent has 6 digits. Check the email and enter all 6.`;
  if (trimmed.length > 6) return `That code is ${trimmed.length} digits — the code we sent has exactly 6. Remove the extra digit${trimmed.length === 7 ? "" : "s"}.`;
  return undefined;
}

/** Configured mode: the emailed LINK token (backend tokenSchema min 10). */
export function linkTokenError(token: string): string | undefined {
  const trimmed = token.trim();
  if (!trimmed)
    return "Open the verification link in your email, or paste its token (the part after ?token=) here.";
  if (trimmed.length < 10)
    return "That token looks too short — paste the whole token from the verification link in your email.";
  return undefined;
}

interface VerifyEmailPayload { token: string }
interface VerifyEmailResponse { ok: boolean; demo?: boolean }

export async function submitVerificationToken(token: string) {
  const payload: VerifyEmailPayload = { token: token.trim() };
  return apiPost<VerifyEmailResponse>(
    ENDPOINTS.authVerifyEmail, payload, { ok: true, demo: true },
  );
}

/** Null when resend can proceed; otherwise the honest blocker copy. */
export function resendBlocker(input: {
  configured: boolean;
  signedIn: boolean;
}): string | null {
  if (input.configured && !input.signedIn) {
    return "Resending needs you signed in — the new link goes to your account email. Sign in first, then resend from here.";
  }
  return null;
}

export async function resendVerification() {
  // Configured + signed out: throw the honest blocker instead of a
  // doomed unauthenticated request. Demo mode falls through to the
  // labelled sample fallback in apiPost.
  const blocker = resendBlocker({
    configured: isBackendConfigured(),
    signedIn: Boolean(readAuthSession()),
  });
  if (blocker) throw new Error(blocker);
  const payload: Record<string, never> = {};
  return apiPost<VerifyEmailResponse>(
    ENDPOINTS.authResendVerification, payload, { ok: true, demo: true }, { auth: true },
  );
}
