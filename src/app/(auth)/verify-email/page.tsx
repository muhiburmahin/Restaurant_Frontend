"use client";
import { CircleCheck, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { focusFirstInvalid } from "@/features/admin/shared";
import { apiErrorMessage, isBackendConfigured, mapFieldErrors } from "@/lib/api/client";
import {
  demoCodeError, linkTokenError, resendVerification, submitVerificationToken,
} from "@/features/auth/verify-email";

const RESEND_SECONDS = 30;

function VerifyEmailInner() {
  const configured = isBackendConfigured();
  const router = useRouter();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  // Backend verification is a single-use emailed LINK token
  // (/verify-email?token=...), not a 6-digit code. The code field
  // below remains for the labelled demo; a real token from the
  // link (or pasted into the field) is what gets submitted.
  const urlToken = searchParams.get("token") ?? "";
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_SECONDS);
  const [resending, setResending] = useState(false);
  const [resentCount, setResentCount] = useState(0);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const { emailSchema } = await import("@/lib/validation/schemas");
    const parsedEmail = emailSchema.safeParse(email);
    // The backend verifies by link token alone; email is only a
    // label here, so it is optional when a backend is configured.
    if (!parsedEmail.success && (!configured || email.trim()))
      errs.email = parsedEmail.error.issues[0]?.message ?? "Enter your email address.";
    const bad = configured ? linkTokenError(urlToken || code) : demoCodeError(code);
    if (bad) errs.code = bad;
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["email", "code"]); return; }
    setBusy(true);
    try {
      const res = await submitVerificationToken(urlToken || code);
      setVerified(true);
      toast(res.isSample ? "Email verified in the demo — welcome to Ember & Oak." : "Email verified — welcome to Ember & Oak.");
    } catch (error) {
      setErrors({ code: mapFieldErrors(error).token ?? apiErrorMessage(error) });
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function onResend() {
    const { emailSchema } = await import("@/lib/validation/schemas");
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setErrors((prev) => ({ ...prev, email: parsedEmail.error.issues[0]?.message ?? "Enter your email address." }));
      document.getElementById("email")?.focus();
      return;
    }
    setErrors((prev) => { const next = { ...prev }; delete next.email; return next; });
    setResending(true);
    try {
      // Backend: POST /auth/resend-verification, Bearer-authenticated,
      // no body — the signed-in account determines the address.
      // Signed out in configured mode this throws the honest
      // sign-in-first blocker instead of a doomed request.
      const res = await resendVerification();
      setResentCount((n) => n + 1);
      setCountdown(RESEND_SECONDS);
      toast(res.isSample
        ? `A new demo code is on its way to ${parsedEmail.data}. (Demo: no email is actually sent.)`
        : `A new verification link is on its way to ${parsedEmail.data}.`);
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setResending(false);
    }
  }

  if (verified) {
    return (
      <div className="text-center">
        <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
        <h1 className="mt-4 font-display text-3xl font-semibold">Email verified</h1>
        <p role="status" className="mt-2 text-ink-muted">
          {email.trim() ? `${email.trim()} is confirmed.` : "Your email address is confirmed."} Your bookings, orders and loyalty points now live under this address.
        </p>
        <Button className="mt-6 w-full" onClick={() => router.push("/account")}>Go to my account</Button>
        <p className="mt-4 text-sm text-ink-muted">
          Hungry already? <Link href="/reservations" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">Book a table</Link>
        </p>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">One last step</p>
      <h1 className="mt-1 flex items-center gap-2.5 font-display text-3xl font-semibold">
        <MailCheck className="size-8 shrink-0 text-gold-text" aria-hidden /> Verify your email
      </h1>
      <p className="mt-2 text-ink-muted">
        {configured
          ? "We sent a verification link to your inbox. Open it to confirm this address is yours — it keeps booking confirmations and loyalty points attached to the right person. Links expire after 24 hours and work once."
          : "In this demo, enter any 6-digit code below to preview confirming your address — it keeps booking confirmations and loyalty points attached to the right person."}
      </p>
      {!configured && (
        <div className="mt-4 rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
          <Badge tone="info">Demo</Badge>
          <p className="mt-1.5">No email is actually sent and there is no real code. Any 6-digit code works here — try <strong>123456</strong>. With a live backend this page uses the emailed verification link instead.</p>
        </div>
      )}
      {configured && urlToken && (
        <p role="status" className="mt-4 rounded-md border border-success/40 bg-success/10 px-4 py-3 text-sm">
          Verification link recognised — press <strong>Verify email</strong> below to finish.
          Nothing is confirmed just by opening this page.
        </p>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <Field id="email" label="Email" required={!configured} optional={configured} error={errors.email}>
          <TextInput id="email" type="email" autoComplete="email" placeholder="name@example.com"
            value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {configured ? (
          <Field id="code" label="Verification token" required={!urlToken} optional={!!urlToken}
            error={errors.code}
            hint={urlToken
              ? "Filled in from your verification link — you can leave this blank."
              : "Paste the token from the verification link in your email (the part after ?token=). Check spam or promotions if it has not arrived."}>
            <TextInput id="code" autoComplete="one-time-code" placeholder="Paste the token from your email link"
              value={code} error={errors.code}
              onChange={(e) => setCode(e.target.value)} />
          </Field>
        ) : (
          <Field id="code" label="Demo 6-digit code" required error={errors.code}
            hint="Demo only: any 6 digits work. A live backend emails a verification link instead of a code.">
            <TextInput id="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123456"
              value={code} error={errors.code}
              className="text-center font-display text-2xl font-semibold tracking-[0.45em]"
              onChange={(e) => setCode(e.target.value)} />
          </Field>
        )}
        <Button type="submit" loading={busy} className="w-full">Verify email</Button>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-ink-muted">{configured ? "Didn't get the link?" : "Didn't get the demo code?"}</span>
        {/* Countdown span has no live role: seconds change every tick
            and would be announced each time (batch 41). */}
        {countdown > 0 ? (
          <span className="flex min-h-11 items-center font-medium text-ink-muted">
            Resend available in {countdown}s
          </span>
        ) : (
          <BoundButton atBound={resending} onClick={onResend}
            className="flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline aria-disabled:opacity-60">
            {resending ? "Sending…" : configured ? "Resend link" : "Resend demo code"}
          </BoundButton>
        )}
      </div>
      {resentCount > 0 && (
        <p role="status" className="text-sm font-medium text-success">
          {configured ? "Link" : "Demo code"} resent {resentCount === 1 ? "once" : `${resentCount} times`} — only the newest {configured ? "link" : "code"} works.
        </p>
      )}

      <p className="mt-6 border-t border-line pt-4 text-sm text-ink-muted">
        Wrong address, or already verified?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">Sign in instead</Link>
        {" "}or <ButtonLink href="/register" variant="ghost" size="sm" className="px-1">create a new account</ButtonLink>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<p role="status" className="py-8 text-center text-ink-muted">Loading verification…</p>}>
      <VerifyEmailInner />
    </Suspense>
  );
}
