"use client";
import { CircleAlert, CircleCheck, MailCheck, MailX, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { focusFirstInvalid } from "@/features/admin/shared";
import { confirmPasswordError, passwordError } from "@/features/auth/password";
import { PasswordField } from "@/features/auth/password-field";
import { apiErrorMessage, isBackendConfigured, mapFieldErrors } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import {
  acceptStaffInvite, classifyTokenError, newsletterTokenAction,
  validateStaffInvite, type NewsletterResult, type StaffInviteView,
} from "./account-api";

/**
 * Emailed-token landing pages: /staff/accept-invite,
 * /newsletter/confirm, /newsletter/unsubscribe (all ?token=…).
 *
 * Safety: nothing mutates on page load. The backend GET newsletter
 * endpoints confirm/unsubscribe immediately, and email scanners
 * prefetch links — so these pages only POST after an explicit
 * button click. Staff-invite validate is a read-only check and is
 * safe to run on load; accepting always needs the form submit.
 * Demo mode shows labelled sample results; configured mode shows
 * the backend's exact errors (expired vs invalid vs already used).
 */

function DemoNote({ children }: { children: React.ReactNode }) {
  if (isBackendConfigured()) return null;
  return (
    <div className="mt-4 rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
      <Badge tone="info">Demo</Badge>
      <p className="mt-1.5">{children}</p>
    </div>
  );
}

function TokenPasteField({ id, value, error, hint, onChange }: {
  id: string; value: string; error?: string; hint: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field id={id} label="Token from your email link" required error={error} hint={hint}>
      <TextInput id={id} autoComplete="one-time-code" placeholder="Paste the token from the link"
        value={value} error={error} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/* --------------------------- staff invite ------------------------------ */

type InviteState =
  | { phase: "validating" }
  | { phase: "needs-token"; error?: string }
  | { phase: "invalid"; message: string; expired: boolean }
  | { phase: "form"; invite: StaffInviteView; isSample: boolean }
  | { phase: "done"; message: string; email: string; isSample: boolean };

export function StaffAcceptInvite() {
  const router = useRouter();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token") ?? "";
  const [token, setToken] = useState(urlToken);
  const [state, setState] = useState<InviteState>(
    urlToken ? { phase: "validating" } : { phase: "needs-token" },
  );
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const validatedFor = useRef<string | null>(null);

  async function validate(rawToken: string) {
    const trimmed = rawToken.trim();
    if (!trimmed) {
      setState({ phase: "needs-token", error: "Paste the token from your invitation email link." });
      return;
    }
    setState({ phase: "validating" });
    try {
      const res = await validateStaffInvite(trimmed);
      setFirstName(res.data.firstName);
      setLastName(res.data.lastName ?? "");
      setState({ phase: "form", invite: res.data, isSample: res.isSample });
    } catch (error) {
      // Expired/invalid are terminal for this link — say so plainly
      // and point at the fix (ask an admin to resend).
      setState({
        phase: "invalid",
        message: apiErrorMessage(error),
        expired: classifyTokenError(error) === "expired",
      });
    }
  }

  useEffect(() => {
    if (!urlToken || validatedFor.current === urlToken) return;
    validatedFor.current = urlToken;
    void validate(urlToken);
    // One-shot check per token; validate reads only its argument.
  }, [urlToken]);

  async function onAccept(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const pw = passwordError(password, "Password");
    if (pw) errs.password = pw;
    const cf = confirmPasswordError(password, confirm);
    if (cf) errs.confirm = cf;
    if (firstName.trim().length > 80) errs.firstName = "First name must be at most 80 characters.";
    if (lastName.trim().length > 80) errs.lastName = "Last name must be at most 80 characters.";
    setErrors(errs);
    if (Object.keys(errs).length) {
      focusFirstInvalid(errs, ["firstName", "lastName", "password", "confirm"]);
      return;
    }
    setBusy(true);
    try {
      const res = await acceptStaffInvite({
        token, password, firstName, lastName,
      });
      setState({ phase: "done", message: res.data.message, email: res.data.email, isSample: res.isSample });
      toast(res.isSample ? "Staff account activated in the demo." : "Staff account activated — sign in with your new password.");
    } catch (error) {
      const fieldErrors = mapFieldErrors(error);
      if (fieldErrors.token || classifyTokenError(error) !== "other") {
        setState({
          phase: "invalid",
          message: fieldErrors.token ?? apiErrorMessage(error),
          expired: classifyTokenError(error) === "expired",
        });
      } else {
        setErrors(fieldErrors);
        toast(apiErrorMessage(error), "error");
      }
    } finally {
      setBusy(false);
    }
  }

  if (state.phase === "done") {
    return (
      <div className="text-center">
        <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
        <h1 className="mt-4 font-display text-3xl font-semibold">You are on the team</h1>
        <p role="status" className="mt-2 text-ink-muted">
          {state.message}
          {state.email ? <> Sign in as <strong className="text-ink">{state.email}</strong>.</> : null}
          {state.isSample ? " (Demo: no account was actually created.)" : ""}
        </p>
        <Button className="mt-6 w-full" onClick={() => router.push("/login")}>Sign in</Button>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">Staff invitation</p>
      <h1 className="mt-1 flex items-center gap-2.5 font-display text-3xl font-semibold">
        <UserRoundPlus className="size-8 shrink-0 text-gold-text" aria-hidden /> Accept your invitation
      </h1>
      <p className="mt-2 text-ink-muted">
        Set a password to activate your Ember &amp; Oak staff account. The invitation
        link works once and expires 72 hours after it was sent.
      </p>
      <DemoNote>
        No backend is connected, so this shows a labelled sample invitation
        (Alex Morgan, Host). Any token works here — try <strong>demo-token</strong>.
      </DemoNote>

      {state.phase === "validating" && (
        <p role="status" className="mt-6 rounded-md bg-surface/70 px-4 py-3 text-sm font-medium">
          Checking your invitation link…
        </p>
      )}

      {state.phase === "needs-token" && (
        <form
          noValidate className="mt-6 space-y-4"
          onSubmit={(e) => { e.preventDefault(); void validate(token); }}
        >
          <p className="text-ink-muted">
            This page needs the token from your invitation email. Open the link in
            that email, or paste the token (the part after <strong>?token=</strong>) below.
          </p>
          <TokenPasteField id="invite-token" value={token} error={state.error}
            hint="Checking the token does not use it up — you set your password next."
            onChange={setToken} />
          <Button type="submit" className="w-full">Check invitation</Button>
        </form>
      )}

      {state.phase === "invalid" && (
        <div className="mt-6 space-y-4">
          <p role="alert" className="flex items-start gap-2 rounded-md border border-error/40 bg-error/5 px-4 py-3 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
            <span>
              <strong>{state.expired ? "This invitation has expired." : "This invitation link is not valid."}</strong>{" "}
              {state.message}
            </span>
          </p>
          <p className="text-ink-muted">
            Ask the manager who invited you to resend the invitation, then open the
            newest email link. If you already accepted, just sign in.
          </p>
          <ButtonLink href="/login" className="w-full">Go to sign in</ButtonLink>
          <button type="button"
            className="flex min-h-11 items-center text-sm font-semibold text-gold-text underline-offset-4 hover:underline"
            onClick={() => { setToken(""); setState({ phase: "needs-token" }); }}>
            Paste a different token instead
          </button>
        </div>
      )}

      {state.phase === "form" && (
        <form onSubmit={onAccept} noValidate className="mt-6 space-y-4">
          <div className="rounded-md bg-surface/70 px-4 py-3 text-sm">
            <p>
              Invited as <strong>{state.invite.email}</strong>
              {state.invite.roles.length > 0 && (
                <> · role{state.invite.roles.length > 1 ? "s" : ""}: <strong>{state.invite.roles.join(", ")}</strong></>
              )}
              {state.isSample && <> <Badge tone="info">Sample data</Badge></>}
            </p>
            {state.invite.expiresAt && (
              <p className="mt-1 text-ink-muted">
                Link expires {formatDate(state.invite.expiresAt)}.
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="firstName" label="First name" optional error={errors.firstName}>
              <TextInput id="firstName" autoComplete="given-name" value={firstName}
                error={errors.firstName} onChange={(e) => setFirstName(e.target.value)} />
            </Field>
            <Field id="lastName" label="Last name" optional error={errors.lastName}>
              <TextInput id="lastName" autoComplete="family-name" value={lastName}
                error={errors.lastName} onChange={(e) => setLastName(e.target.value)} />
            </Field>
          </div>
          <PasswordField id="password" label="Set a password" value={password}
            error={errors.password} autoComplete="new-password"
            placeholder="At least 8 characters, with a letter and a number"
            hint="At least 8 characters, including a letter and a number."
            onChange={setPassword} />
          <PasswordField id="confirm" label="Confirm password" value={confirm}
            error={errors.confirm} autoComplete="new-password"
            placeholder="Same password again" onChange={setConfirm} />
          <Button type="submit" loading={busy} className="w-full">
            Activate my staff account
          </Button>
          <p className="text-sm text-ink-muted">
            Wrong person? Close this page and ignore the email — nothing is
            activated until you submit this form.
          </p>
        </form>
      )}
    </div>
  );
}

/* ----------------------------- newsletter ------------------------------ */

export function NewsletterTokenPage({ kind }: { kind: "confirm" | "unsubscribe" }) {
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token") ?? "";
  const [token, setToken] = useState(urlToken);
  const [tokenError, setTokenError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(NewsletterResult & { isSample: boolean }) | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const confirm = kind === "confirm";
  const Icon = confirm ? MailCheck : MailX;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token.trim()) {
      setTokenError("Paste the token from your email link first.");
      document.getElementById("newsletter-token")?.focus();
      return;
    }
    setTokenError(undefined);
    setFailure(null);
    setBusy(true);
    try {
      // Explicit click only — never on page load (link prefetchers).
      const res = await newsletterTokenAction(kind, token);
      setResult({ ...res.data, isSample: res.isSample });
      toast(res.isSample
        ? (confirm ? "Subscription confirmed in the demo." : "Unsubscribed in the demo.")
        : res.data.message);
    } catch (error) {
      setFailure(apiErrorMessage(error));
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="text-center">
        <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
        <h1 className="mt-4 font-display text-3xl font-semibold">
          {confirm ? "Subscription confirmed" : "You are unsubscribed"}
        </h1>
        <p role="status" className="mt-2 text-ink-muted">
          {result.message}
          {result.email ? <> (<strong className="text-ink">{result.email}</strong>)</> : null}
          {result.isSample ? " Sample result — no backend is connected." : ""}
        </p>
        <p className="mt-3 text-sm text-ink-muted">
          {confirm
            ? "Every newsletter includes an unsubscribe link if you change your mind."
            : "Changed your mind later? You can subscribe again from the footer of any page."}
        </p>
        <ButtonLink href="/" className="mt-6 w-full">Back to Ember &amp; Oak</ButtonLink>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">Newsletter</p>
      <h1 className="mt-1 flex items-center gap-2.5 font-display text-3xl font-semibold">
        <Icon className="size-8 shrink-0 text-gold-text" aria-hidden />
        {confirm ? "Confirm your subscription" : "Unsubscribe"}
      </h1>
      <p className="mt-2 text-ink-muted">
        {confirm
          ? "One click to start receiving Ember & Oak menus, events and offers by email."
          : "One click to stop receiving Ember & Oak newsletter emails. Booking and order emails are not affected."}
      </p>
      <p className="mt-2 text-sm text-ink-muted">
        Nothing happens just by opening this page — email apps sometimes pre-open
        links, so {confirm ? "confirming" : "unsubscribing"} only happens when you
        press the button below.
      </p>
      <DemoNote>
        No backend is connected, so the button shows a labelled sample result.
        Any token works here — try <strong>demo-token</strong>.
      </DemoNote>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        {!urlToken && (
          <TokenPasteField id="newsletter-token" value={token} error={tokenError}
            hint="From the link in your email (the part after ?token=)."
            onChange={setToken} />
        )}
        {failure && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-error/40 bg-error/5 px-4 py-3 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-error" aria-hidden />
            <span>
              <strong>That link did not work.</strong> {failure}{" "}
              {confirm
                ? "Confirmation links expire after 48 hours — subscribe again from the footer to get a fresh one."
                : "Try the unsubscribe link in a more recent newsletter email."}
            </span>
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full"
          variant={confirm ? "primary" : "destructive"}>
          {confirm ? "Yes, confirm my subscription" : "Yes, unsubscribe me"}
        </Button>
        <p className="text-center text-sm text-ink-muted">
          {confirm ? "Did not ask for this? " : "Still want our emails? "}
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
            {confirm ? "Just close this page — you will not be subscribed." : "Close this page — nothing changes."}
          </Link>
        </p>
      </form>
    </div>
  );
}
