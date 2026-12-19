"use client";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { FocusOnMount } from "@/components/ui/focus-on-mount";
import { focusFirstInvalid } from "@/features/admin/shared";
import { apiErrorMessage, apiPost, login, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState<string | undefined>();
  const [resetSent, setResetSent] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    const { fieldErrors, loginSchema } = await import("@/lib/validation/schemas");
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs); focusFirstInvalid(errs, ["email", "password"]); return;
    }
    setErrors({}); setBusy(true);
    try {
      const res = await login(parsed.data.email, parsed.data.password);
      toast(res.isSample ? "Signed in to the demo account (sample data)." : "Welcome back to Ember & Oak.");
      router.push("/account");
    } catch (error) {
      // Real backend rejection (e.g. wrong password) — never sign in.
      setErrors(mapFieldErrors(error));
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function onReset(e: FormEvent): Promise<void> {
    e.preventDefault();
    const { emailSchema } = await import("@/lib/validation/schemas");
    const parsed = emailSchema.safeParse(resetEmail);
    if (!parsed.success) {
      setResetError(parsed.error.issues[0]?.message);
      document.getElementById("reset-email")?.focus(); return;
    }
    setResetError(undefined); setResetBusy(true);
    try {
      await apiPost(ENDPOINTS.authForgotPassword, { email: parsed.data }, { ok: true });
      setResetSent(true);
      toast("If that email has an account, a reset link is on its way.");
    } catch (error) {
      setResetError(mapFieldErrors(error).email ?? apiErrorMessage(error));
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <div>
      <p className="eyebrow">Welcome back</p>
      <h1 className="mt-1 font-display text-3xl font-semibold">Sign in</h1>
      <p className="mt-2 text-ink-muted">Bookings, orders and loyalty points in one place.</p>
      <div className="mt-4 rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
        <Badge tone="info">Demo</Badge>
        <p className="mt-1.5">Any valid email and password signs you into the sample account — nothing is stored. Owner? Open the <Link href="/dashboard" className="font-semibold text-gold-text underline underline-offset-4">admin demo</Link> instead.</p>
      </div>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <Field id="email" label="Email" required error={errors.email}>
          <TextInput id="email" type="email" autoComplete="email" placeholder="name@example.com"
            value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field id="password" label="Password" required error={errors.password}>
          <div className="relative">
            <TextInput id="password" type={show ? "text" : "password"} autoComplete="current-password"
              placeholder="Your password" className="pr-24" value={password} error={errors.password}
              onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show}
              className="absolute right-1 top-1/2 flex min-h-11 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-gold-text hover:bg-surface">
              {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </Field>
        <Button type="submit" loading={busy} className="w-full">Sign in</Button>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" aria-expanded={resetOpen}
          onClick={() => { setResetOpen((o) => !o); setResetSent(false); if (!resetEmail) setResetEmail(email); }}
          className="flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
          Forgot password?
        </button>
        <span>New here? <Link href="/register" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">Create an account</Link></span>
      </div>

      {resetOpen && (
        <div className="mt-2 rounded-md border border-line bg-surface/60 p-4">
          {resetSent ? (
            <FocusOnMount role="status" className="text-sm font-medium text-success">
              Reset link requested for {resetEmail}. Check your inbox — the link expires in 60 minutes. (Demo: no email is actually sent.)
            </FocusOnMount>
          ) : (
            <form onSubmit={onReset} noValidate className="space-y-3">
              <Field id="reset-email" label="Email for the reset link" required error={resetError}>
                <TextInput id="reset-email" type="email" autoComplete="email" placeholder="name@example.com"
                  value={resetEmail} error={resetError} onChange={(e) => setResetEmail(e.target.value)} />
              </Field>
              <Button type="submit" variant="secondary" size="sm" loading={resetBusy}>Send reset link</Button>
            </form>
          )}
        </div>
      )}

      <p className="mt-6 border-t border-line pt-4 text-sm text-ink-muted">
        Prefer not to sign in? Continue as guest below — booking and ordering need only your name and phone.
      </p>
    </div>
  );
}
