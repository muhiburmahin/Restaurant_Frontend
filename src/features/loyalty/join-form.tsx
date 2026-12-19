"use client";
import { Gift, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { loyaltyJoinRoute } from "@/features/loyalty/join-routing";
import { SuccessCard, focusFirstInvalid } from "@/features/public-content/shared";
import { isBackendConfigured } from "@/lib/api/client";
import { readAuthSession } from "@/lib/auth/session";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";

const joinSchema = z.object({ name: nameSchema, email: emailSchema, phone: phoneSchema });
type JoinValues = z.infer<typeof joinSchema>;
type JoinErrors = Partial<Record<keyof JoinValues, string>>;

export function LoyaltyJoinForm() {
  const { toast } = useToast();
  const router = useRouter();
  const configured = isBackendConfigured();
  const [signedIn, setSignedIn] = useState(false);
  const [form, setForm] = useState<JoinValues>({ name: "", email: "", phone: "" });
  const [errors, setErrors] = useState<JoinErrors>({});
  const [sending, setSending] = useState(false);
  const [joined, setJoined] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // Hydration-safe sessionStorage read: must run after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSignedIn(Boolean(readAuthSession()));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = joinSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    setErrors({});
    // Backend has no passwordless loyalty-join endpoint: loyalty
    // attaches to a registered account (welcome points land on
    // email verification). Demo mode keeps the labelled sample
    // flow; configured mode routes to the real account flow —
    // register (then verify email) or, when already signed in,
    // the account page where the real balance lives. Nothing is
    // posted to an invented endpoint and no join is faked.
    const route = loyaltyJoinRoute({
      configured,
      signedIn: Boolean(readAuthSession()),
    });
    if (route.kind === "register") {
      toast("Ember Rewards joins with an account — create yours and verify your email to receive the 100 welcome points.");
      router.push(route.href);
      return;
    }
    if (route.kind === "account") {
      toast("You are already signed in — your Ember Rewards balance lives in your account.");
      router.push(route.href);
      return;
    }
    setSending(true);
    void parsed.data;
    setJoined(true);
    toast("Welcome to Ember Rewards — 100 welcome points added.");
    setSending(false);
  }

  const set = (key: keyof JoinValues) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  if (joined) {
    return (
      <SuccessCard title={`Welcome, ${form.name.split(" ")[0]}`}
        line="You're in Ember Rewards and 100 welcome points are already on your account. Earn 1 point per $1 from your next visit — we'll text your balance after each meal.">
        <p className="flex items-center gap-2 font-semibold text-gold-text">
          <Gift className="size-5" aria-hidden /> +100 welcome points
        </p>
      </SuccessCard>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5">
      {configured && (
        <p role="status" className="rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
          {signedIn
            ? "You are signed in, so Ember Rewards is already attached to your account — your real points balance is in your account."
            : "Ember Rewards joins with a free account: create one and verify your email, and the 100 welcome points land automatically. There is no separate passwordless join."}
        </p>
      )}
      <Field id="loy-name" label="Your name" required error={errors.name}>
        <TextInput id="loy-name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Maya Rahman" />
      </Field>
      <Field id="loy-email" label="Email" required error={errors.email}>
        <TextInput id="loy-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} placeholder="name@example.com" />
      </Field>
      <Field id="loy-phone" label="Phone" required error={errors.phone}
        hint="Your phone number is your membership card — points land here.">
        <TextInput id="loy-phone" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="+1 555 010 2211" />
      </Field>
      <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
        <Send className="size-5" aria-hidden />{" "}
        {configured && signedIn
          ? "See my points"
          : configured
            ? "Create account — get 100 points"
            : "Join free — get 100 points"}
      </Button>
      {configured && !signedIn ? (
        <p className="text-sm text-ink-muted">
          Already have an account?{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
            Sign in
          </Link>{" "}
          and your points are already attached.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">No card, no app required. Unsubscribe or leave any time.</p>
      )}
    </form>
  );
}
