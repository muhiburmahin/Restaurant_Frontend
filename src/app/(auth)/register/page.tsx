"use client";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { focusFirstInvalid } from "@/features/admin/shared";
import { apiErrorMessage, mapFieldErrors, register } from "@/lib/api/client";
import { splitName } from "@/lib/api/mappers";

interface RegisterForm {
  name: string; email: string; phone: string; password: string;
}

export default function RegisterPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<RegisterForm>({
    name: "", email: "", phone: "", password: "",
  });
  const [consent, setConsent] = useState(false);
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof RegisterForm) =>
    (e: React.ChangeEvent<HTMLInputElement>): void =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    const { fieldErrors, registerSchema } = await import("@/lib/validation/schemas");
    const parsed = registerSchema.safeParse(form);
    const errs: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
    if (!consent) errs.consent = "Tick the box to agree to the terms and privacy notice.";
    if (Object.keys(errs).length) {
      setErrors(errs); focusFirstInvalid(errs, ["name", "email", "phone", "password", "consent"]); return;
    }
    setErrors({}); setBusy(true);
    try {
      // Backend RegisterDto: firstName/lastName/email/phone/password
      // (strict — no name/consent fields). Consent stays client-side.
      const res = await register({
        ...splitName(parsed.success ? parsed.data.name : form.name),
        email: (parsed.success ? parsed.data.email : form.email).trim(),
        phone: (parsed.success ? parsed.data.phone : form.phone).trim() || undefined,
        password: form.password,
      });
      toast(res.isSample ? `Demo account created for ${form.name.trim()} (sample data).` : `Welcome to Ember & Oak, ${form.name.trim()}.`);
      router.push("/account");
    } catch (error) {
      setErrors(mapFieldErrors(error, { firstName: "name", lastName: "name" }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="eyebrow">Join Ember &amp; Oak</p>
      <h1 className="mt-1 font-display text-3xl font-semibold">Create an account</h1>
      <p className="mt-2 text-ink-muted">Faster rebooking, order history and loyalty points — 1 point per $1, 500 points = $25.</p>
      <div className="mt-4 rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
        <Badge tone="info">Demo</Badge>
        <p className="mt-1.5">This creates a sample account only — nothing is stored. Guest booking and ordering always stay available without an account.</p>
      </div>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <Field id="name" label="Full name" required error={errors.name}>
          <TextInput id="name" autoComplete="name" placeholder="Maya Rahman" value={form.name} error={errors.name} onChange={set("name")} />
        </Field>
        <Field id="email" label="Email" required error={errors.email}>
          <TextInput id="email" type="email" autoComplete="email" placeholder="name@example.com" value={form.email} error={errors.email} onChange={set("email")} />
        </Field>
        <Field id="phone" label="Phone" required error={errors.phone} hint="We text booking and order updates here.">
          <TextInput id="phone" type="tel" autoComplete="tel" placeholder="+1 555 010 2211" value={form.phone} error={errors.phone} onChange={set("phone")} />
        </Field>
        <Field id="password" label="Password" required error={errors.password} hint="At least 8 characters.">
          <div className="relative">
            <TextInput id="password" type={show ? "text" : "password"} autoComplete="new-password"
              placeholder="8+ characters" className="pr-24" value={form.password} error={errors.password} onChange={set("password")} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show}
              className="absolute right-1 top-1/2 flex min-h-11 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-gold-text hover:bg-surface">
              {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </Field>
        <div>
          <label htmlFor="consent" className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <input id="consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}
              aria-invalid={!!errors.consent} aria-describedby={errors.consent ? "consent-error" : undefined}
              className="mt-0.5 size-5 shrink-0 accent-[#7a5a1e]" />
            <span>I agree to the <Link href="/terms" className="font-semibold text-gold-text underline underline-offset-4">terms</Link> and{" "}
              <Link href="/privacy" className="font-semibold text-gold-text underline underline-offset-4">privacy notice</Link>. <span aria-hidden className="text-error">*</span></span>
          </label>
          {errors.consent && <p id="consent-error" role="alert" className="mt-1 text-sm font-medium text-error">{errors.consent}</p>}
        </div>
        <Button type="submit" loading={busy} className="w-full">Create account</Button>
      </form>

      <p className="mt-4 text-sm">Already have an account?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">Sign in</Link>
      </p>
      <p className="mt-2 border-t border-line pt-4 text-sm text-ink-muted">
        No account needed to book or order — continue as guest below with just your name and phone.
      </p>
    </div>
  );
}
