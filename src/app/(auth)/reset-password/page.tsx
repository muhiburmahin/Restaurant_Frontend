"use client";
import { CircleCheck, Eye, EyeOff, KeyRound, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { FocusOnMount } from "@/components/ui/focus-on-mount";
import { focusFirstInvalid } from "@/features/admin/shared";
import { apiErrorMessage, apiPost, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";

function PasswordField({ id, label, value, error, autoComplete, placeholder, onChange }:
  { id: string; label: string; value: string; error?: string; autoComplete: string; placeholder: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <Field id={id} label={label} required error={error}>
      <div className="relative">
        <TextInput id={id} type={show ? "text" : "password"} autoComplete={autoComplete}
          placeholder={placeholder} className="pr-24" value={value} error={error}
          onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show}
          aria-label={`${show ? "Hide" : "Show"} ${label.toLowerCase()}`}
          className="absolute right-1 top-1/2 flex min-h-11 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-gold-text hover:bg-surface">
          {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </Field>
  );
}

function maskToken(token: string): string {
  if (token.length <= 8) return "••••••••";
  return `${token.slice(0, 4)}••••••••${token.slice(-4)}`;
}

function ResetPasswordInner() {
  const router = useRouter();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token") ?? "";

  // Request-a-link form
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestSent, setRequestSent] = useState(false);

  // Set-new-password form
  const [token, setToken] = useState(urlToken);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onRequest(e: FormEvent) {
    e.preventDefault();
    const { emailSchema } = await import("@/lib/validation/schemas");
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message);
      document.getElementById("reset-email")?.focus();
      return;
    }
    setEmailError(undefined);
    setRequestBusy(true);
    try {
      const res = await apiPost(ENDPOINTS.authForgotPassword, { email: parsed.data }, { ok: true, demo: true });
      setRequestSent(true);
      toast(res.isSample
        ? "If that email has an account, a reset link is on its way. (Demo: no email is actually sent.)"
        : "If that email has an account, a reset link is on its way.");
    } catch (error) {
      setEmailError(mapFieldErrors(error).email ?? apiErrorMessage(error));
    } finally {
      setRequestBusy(false);
    }
  }

  async function onSetPassword(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!token.trim()) errs.token = "Paste the reset token from the link in your email — or request a fresh link above.";
    if (!password) errs.password = "Enter a new password.";
    else if (password.length < 8) errs.password = `Password is ${password.length} character${password.length === 1 ? "" : "s"} — use at least 8 characters.`;
    if (!confirm) errs.confirm = "Re-enter the new password to confirm it.";
    else if (password && confirm !== password) errs.confirm = "Passwords do not match — re-enter the same password in both fields.";
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["token", "password", "confirm"]); return; }
    setBusy(true);
    try {
      const res = await apiPost(ENDPOINTS.authResetPassword, { token: token.trim(), password }, { ok: true, demo: true });
      setDone(true);
      toast(res.isSample ? "Password reset in the demo — sign in with your new password." : "Password updated — sign in with your new password.");
    } catch (error) {
      setErrors(mapFieldErrors(error));
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <FocusOnMount className="text-center">
        <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
        <h1 className="mt-4 font-display text-3xl font-semibold">Password updated</h1>
        <p role="status" className="mt-2 text-ink-muted">
          Your new password is set. For safety, other signed-in sessions are signed out — sign in again here.
        </p>
        <Button className="mt-6 w-full" onClick={() => router.push("/login")}>Sign in with new password</Button>
        <p className="mt-4 text-sm text-ink-muted">
          No account needed to book or order — guest checkout always works with just your name and phone.
        </p>
      </FocusOnMount>
    );
  }

  return (
    <div>
      <p className="eyebrow">Account recovery</p>
      <h1 className="mt-1 flex items-center gap-2.5 font-display text-3xl font-semibold">
        <KeyRound className="size-8 shrink-0 text-gold-text" aria-hidden /> Reset password
      </h1>
      <p className="mt-2 text-ink-muted">
        Request a reset link by email, or — if you already opened one — set your new password below.
      </p>
      <div className="mt-4 rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
        <Badge tone="info">Demo</Badge>
        <p className="mt-1.5">No email is actually sent and nothing is stored. Any token works in the form below — try <strong>demo-token</strong>.</p>
      </div>

      {urlToken && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-md border border-success/40 bg-success/10 px-4 py-3 text-sm">
          <MailCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>Reset link recognised — token <strong className="break-all">{maskToken(urlToken)}</strong> is filled in below.
          Links expire 60 minutes after they are sent.</span>
        </p>
      )}

      <section aria-labelledby="request-heading" className="mt-6">
        <h2 id="request-heading" className="font-display text-xl font-semibold">1 · Request a reset link</h2>
        {requestSent ? (
          <p role="status" className="mt-3 rounded-md border border-success/40 bg-success/10 px-4 py-3 text-sm font-medium">
            If {email.trim()} has an account, a reset link is on its way — it expires in 60 minutes.
            (Demo: no email is actually sent; use the form below with any token.)
          </p>
        ) : (
          <form onSubmit={onRequest} noValidate className="mt-3 space-y-4">
            <Field id="reset-email" label="Email" required error={emailError}
              hint="We reply the same way whether or not the address has an account, so nobody can probe for registered emails.">
              <TextInput id="reset-email" type="email" autoComplete="email" placeholder="name@example.com"
                value={email} error={emailError} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" variant="secondary" loading={requestBusy} className="w-full">Send reset link</Button>
          </form>
        )}
      </section>

      <section aria-labelledby="set-heading" className="mt-8 border-t border-line pt-6">
        <h2 id="set-heading" className="font-display text-xl font-semibold">2 · Set a new password</h2>
        <form onSubmit={onSetPassword} noValidate className="mt-3 space-y-4">
          <Field id="token" label="Reset token" required error={errors.token}
            hint={urlToken ? "Filled in from your reset link." : "From the reset link in your email (the part after ?token=)."}>
            <TextInput id="token" autoComplete="one-time-code" placeholder="Paste the token from your reset link"
              value={token} error={errors.token} onChange={(e) => setToken(e.target.value)} />
          </Field>
          <PasswordField id="password" label="New password" value={password} error={errors.password}
            autoComplete="new-password" placeholder="At least 8 characters" onChange={setPassword} />
          <PasswordField id="confirm" label="Confirm new password" value={confirm} error={errors.confirm}
            autoComplete="new-password" placeholder="Same password again" onChange={setConfirm} />
          <Button type="submit" loading={busy} className="w-full">Set new password</Button>
        </form>
      </section>

      <p className="mt-6 border-t border-line pt-4 text-sm text-ink-muted">
        Remembered it after all?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">Back to sign in</Link>
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<p role="status" className="py-8 text-center text-ink-muted">Loading password reset…</p>}>
      <ResetPasswordInner />
    </Suspense>
  );
}
