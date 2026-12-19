"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, CircleAlert, Clock, Minus, Plus, Timer } from "lucide-react";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { WAITLIST } from "@/lib/sample/waitlist";
import { apiErrorMessage, apiPost, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { areaSlug } from "@/lib/api/mappers";
import { countLabel, durationMinutes, formatCountdown, formatDate, formatMinutes } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, Card, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { focusFirstError } from "./booking";
import type { WaitlistValues } from "./schemas";

type WaitlistErrors = Partial<Record<keyof WaitlistValues, string>>;
/** Backend JoinWaitlistDto — distinct from the form values. */
interface JoinWaitlistPayload {
  guestName: string; guestPhone: string; partySize: number;
  areaSlug?: string; smsConsent: true;
}
interface WaitlistResponse {
  code?: string; position?: number | null;
  estimatedWaitMinutes?: { min: number; max: number } | number;
}
interface LeaveWaitlistPayload { phone: string }

export interface WaitlistPrefill {
  area?: string;
  guests?: number;
  date?: string;
  time?: string;
}

type Stage = "join" | "waiting" | "ready" | "expired" | "left" | "seated";

export function WaitlistForm({ prefill }: { prefill: WaitlistPrefill }) {
  const { toast } = useToast();
  const [stage, setStage] = useState<Stage>("join");
  // Stage swaps unmount the clicked button (join/leave/check-in) and
  // focus would drop to <body>: move it to the new stage heading.
  // The auto "expired" transition must NOT steal focus mid-read.
  const stageHeadingRef = useRef<HTMLHeadingElement>(null);
  const prevStageRef = useRef<Stage>("join");
  useEffect(() => {
    const prev = prevStageRef.current;
    prevStageRef.current = stage;
    if (prev === stage || stage === "expired") return;
    if (stage === "join") document.getElementById("name")?.focus();
    else stageHeadingRef.current?.focus({ preventScroll: false });
  }, [stage]);
  const [errors, setErrors] = useState<WaitlistErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [isSample, setIsSample] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(10 * 60);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [partySize, setPartySize] = useState(
    prefill.guests && prefill.guests >= 1 ? Math.min(prefill.guests, 12) : 2,
  );
  const [area, setArea] = useState(
    prefill.area && RESTAURANT.areas.includes(prefill.area) ? prefill.area : "",
  );
  const [smsConsent, setSmsConsent] = useState(false);

  const [livePosition, setLivePosition] = useState<number | null>(null);
  const [liveWait, setLiveWait] = useState<number | null>(null);
  const [waitlistCode, setWaitlistCode] = useState<string | null>(null);
  const position = livePosition ?? WAITLIST.length + 1; // sample queue + you
  const quotedWait = liveWait ?? RESTAURANT.walkInWaitMinutes;

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  const clearError = (key: keyof WaitlistValues) =>
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  async function join() {
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ waitlistSchema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const values: WaitlistValues = { name, phone, partySize, smsConsent };
    const result = waitlistSchema.safeParse(values);
    if (!result.success) {
      const errs = fieldErrors(result.error);
      setErrors(errs);
      focusFirstError(errs, ["name", "phone", "partySize", "smsConsent"]);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      // Backend JoinWaitlistDto: areaSlug, no requested date/time
      // (the waitlist is for tonight's walk-in queue).
      const payload: JoinWaitlistPayload = {
        guestName: name.trim(), guestPhone: phone.trim(), partySize,
        areaSlug: area ? areaSlug(area) : undefined, smsConsent: true,
      };
      const { data, isSample: sample } = await apiPost<WaitlistResponse>(
        ENDPOINTS.waitlist,
        payload,
        { position, estimatedWaitMinutes: quotedWait },
      );
      if (!sample) {
        if (data.code) setWaitlistCode(data.code);
        if (typeof data.position === "number") setLivePosition(data.position);
        const wait = data.estimatedWaitMinutes;
        const waitMax = typeof wait === "number" ? wait
          : wait && typeof wait === "object" ? wait.max : null;
        if (waitMax !== null) setLiveWait(durationMinutes(waitMax));
      }
      setIsSample(sample);
      setStage("waiting");
      toast(`You are on the list — position ${!sample && typeof data.position === "number" ? data.position : position}.`);
    } catch (error) {
      setErrors(mapFieldErrors(error, { guestName: "name", guestPhone: "phone" }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  }

  function simulateTableReady() {
    setStage("ready");
    setHoldSeconds(10 * 60);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setHoldSeconds((s) => {
        if (s <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          setStage("expired");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  async function leave() {
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      // Backend leave needs the waitlist code + phone. In demo mode
      // there is no code, so the labelled fallback applies.
      const payload: LeaveWaitlistPayload = { phone: phone.trim() };
      await apiPost<{ left: boolean }>(
        ENDPOINTS.waitlistLeave(waitlistCode ?? "demo"),
        payload,
        { left: true },
      );
      setStage("left");
      toast("You have left the waitlist.");
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    }
  }

  const holdLabel = formatCountdown(holdSeconds);
  // Screen readers must not hear the countdown every second (batch 41):
  // the visible timer is readable on demand (role=timer, no live region)
  // and this sr-only status text changes only at milestones, so polite
  // announcements happen at 5 minutes, 1 minute and 30 seconds left.
  const holdMilestone =
    holdSeconds > 300 ? "Your table is being held for 10 minutes."
    : holdSeconds > 60 ? "5 minutes left on your table hold."
    : holdSeconds > 30 ? "1 minute left on your table hold."
    : "30 seconds left on your table hold.";

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1.2fr_1fr]">
      <div>
        {prefill.time && prefill.date && stage === "join" && (
          <p className="mb-5 rounded-md bg-surface px-4 py-3 text-[15px]">
            The {prefill.time} slot on {formatDate(prefill.date)}
            {area ? ` in the ${area}` : ""} is full — join the waitlist and we will text you
            if a table opens, or seat you as a walk-in.
          </p>
        )}

        {stage === "join" && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void join(); }} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="name" label="Full name" required error={errors.name}>
                <TextInput id="name" autoComplete="name" value={name} error={errors.name}
                  placeholder="e.g. Jordan Lee"
                  onChange={(e) => { setName(e.target.value); clearError("name"); }} />
              </Field>
              <Field id="phone" label="Mobile number" required error={errors.phone}
                hint="We text this number when your table is ready">
                <TextInput id="phone" type="tel" autoComplete="tel" value={phone} error={errors.phone}
                  placeholder="+1 555 010 2211"
                  onChange={(e) => { setPhone(e.target.value); clearError("phone"); }} />
              </Field>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p id="partySize-label" className="text-sm font-semibold">
                  Party size <span aria-hidden className="text-error">*</span>
                </p>
                <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby="partySize-label"
                  aria-describedby={errors.partySize ? "partySize-error" : undefined}>
                  <BoundButton id="partySize" aria-label="Remove one guest" atBound={partySize <= 1}
                    onClick={() => { setPartySize((g) => Math.max(1, g - 1)); clearError("partySize"); }}
                    className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-secondary aria-disabled:opacity-40">
                    <Minus className="size-5" aria-hidden />
                  </BoundButton>
                  <span aria-live="polite" className="min-w-16 text-center text-lg font-semibold">
                    {partySize} guest{partySize === 1 ? "" : "s"}
                  </span>
                  <BoundButton aria-label="Add one guest" atBound={partySize >= 12}
                    onClick={() => { setPartySize((g) => Math.min(12, g + 1)); clearError("partySize"); }}
                    className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-secondary aria-disabled:opacity-40">
                    <Plus className="size-5" aria-hidden />
                  </BoundButton>
                </div>
                {partySize > RESTAURANT.maxOnlinePartySize && (
                  <p className="mt-2 text-sm text-ink-muted">
                    Larger parties seat best through{" "}
                    <Link href="/private-dining" className="font-semibold text-gold-text underline-offset-4 hover:underline">
                      Private Dining
                    </Link>.
                  </p>
                )}
                {errors.partySize && (
                  <p id="partySize-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.partySize}
                  </p>
                )}
              </div>
              <Field id="area" label="Preferred area" optional hint="First available if you leave this blank">
                <SelectInput id="area" value={area} onChange={(e) => setArea(e.target.value)}>
                  <option value="">First available</option>
                  {RESTAURANT.areas.map((a) => <option key={a} value={a}>{a}</option>)}
                </SelectInput>
              </Field>
            </div>
            <div>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-line bg-surface/50 px-4 py-3">
                <input id="smsConsent" type="checkbox" checked={smsConsent}
                  onChange={(e) => { setSmsConsent(e.target.checked); clearError("smsConsent"); }}
                  className="mt-0.5 size-5 shrink-0 accent-[#7a5a1e]"
                  aria-invalid={!!errors.smsConsent}
                  aria-describedby={errors.smsConsent ? "smsConsent-error" : undefined} />
                <span className="text-[15px]">
                  Text me when my table is ready. <span aria-hidden className="text-error">*</span>
                  <span className="block text-sm text-ink-muted">
                    One or two texts about this wait only. Reply STOP to opt out at any time.
                  </span>
                </span>
              </label>
              {errors.smsConsent && (
                <p id="smsConsent-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-error">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{errors.smsConsent}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" loading={submitting}>Join the waitlist</Button>
              <p className="flex items-center gap-1.5 text-sm text-ink-muted">
                <Clock className="size-4" aria-hidden />
                Quoted wait tonight: about {countLabel(quotedWait, "minute")} <SampleBadge />
              </p>
            </div>
          </form>
        )}

        {stage !== "join" && stage !== "left" && stage !== "seated" && (
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Waitlist · {name.trim()}</p>
                <h2 ref={stageHeadingRef} tabIndex={-1} className="mt-1 font-display text-3xl font-semibold outline-none">
                  {stage === "waiting" && `You are number ${position} in line`}
                  {stage === "ready" && "Your table is ready"}
                  {stage === "expired" && "The hold has expired"}
                </h2>
              </div>
              {isSample && <SampleBadge />}
            </div>
            {stage === "waiting" && (
              <>
                <p className="mt-3 text-ink-muted">
                  Party of {partySize}{area ? ` · ${area}` : " · first available"}. Quoted wait
                  about {countLabel(quotedWait, "minute")}. We will text {phone.trim()} when your table is
                  ready and hold it for <strong className="text-ink">10 minutes</strong> — reply
                  STOP to leave the list by text.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button variant="secondary" onClick={simulateTableReady}>
                    <BellRing className="size-5" aria-hidden /> Demo: simulate table-ready text
                  </Button>
                  <Button variant="ghost" onClick={() => void leave()}>Leave the waitlist</Button>
                </div>
                <p className="mt-3 text-sm text-ink-muted">
                  The demo button shows exactly what happens when your table-ready text arrives.
                </p>
              </>
            )}
            {stage === "ready" && (
              <>
                <p className="mt-3 flex items-center gap-2 text-lg">
                  <Timer className="size-5 text-gold-text" aria-hidden />
                  We are holding your table for{" "}
                  <strong role="timer" aria-label={`${holdLabel} left on your table hold`}>{holdLabel}</strong>
                  <span className="sr-only" aria-live="polite">{holdMilestone}</span> — please check in at the host stand.
                </p>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface" role="progressbar"
                  aria-valuemin={0} aria-valuemax={600} aria-valuenow={holdSeconds}
                  aria-label="Time left on your table hold">
                  <div className="h-full rounded-full bg-primary transition-all duration-1000"
                    style={{ width: `${(holdSeconds / 600) * 100}%` }} />
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button onClick={() => { if (timerRef.current) clearInterval(timerRef.current); setStage("seated"); toast("Checked in — enjoy your meal."); }}>
                    I am here — check in
                  </Button>
                  <Button variant="ghost" onClick={() => void leave()}>Give up my table</Button>
                </div>
              </>
            )}
            {waitlistCode && (
              <p className="mt-4 text-sm text-ink-muted">
                Entry code <strong className="text-ink">{waitlistCode}</strong> —{" "}
                <Link href={`/track?type=waitlist&code=${encodeURIComponent(waitlistCode)}`}
                  className="font-semibold text-gold-text underline-offset-4 hover:underline">
                  check your place later
                </Link>{" "}
                with this code and your phone number.
              </p>
            )}
            {stage === "expired" && (
              <>
                <p className="mt-3 text-ink-muted">
                  The 10-minute hold ran out, so the table went to the next party. Rejoin and we
                  will put you back in line, or book ahead for another night.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button onClick={() => setStage("join")}>Rejoin the waitlist</Button>
                  <Button variant="secondary" onClick={() => void leave()}>Leave the waitlist</Button>
                </div>
              </>
            )}
          </Card>
        )}

        {(stage === "left" || stage === "seated") && (
          <Card className="text-center">
            <h2 ref={stageHeadingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none">{stage === "seated" ? "Checked in — enjoy your meal" : "You are off the list"}</h2>
            <p className="mx-auto mt-2 max-w-md text-ink-muted">
              {stage === "seated"
                ? "Your table is yours. Book ahead next time and skip the wait entirely."
                : "No more texts from us about this wait. Book ahead next time and the table is yours from the start."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button onClick={() => setStage("join")}>Rejoin the waitlist</Button>
              <Link href="/reservations"
                className="inline-flex min-h-11 items-center font-semibold text-gold-text underline-offset-4 hover:underline">
                Book a table instead
              </Link>
            </div>
          </Card>
        )}
      </div>

      <aside aria-labelledby="queue-heading" className="rounded-lg border border-line bg-surface/60 p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="queue-heading" className="font-display text-xl font-semibold">Tonight&apos;s queue</h2>
          <SampleBadge />
        </div>
        <ol className="mt-4 space-y-3">
          {WAITLIST.map((entry) => (
            <li key={entry.position} className="flex items-center justify-between gap-3 rounded-md bg-background/60 px-4 py-3">
              <span>
                <span className="font-semibold">{entry.position}. {entry.name}</span>
                <span className="block text-sm text-ink-muted">
                  Party of {entry.partySize} · quoted {entry.quotedWait}
                </span>
              </span>
              <Badge tone={entry.status.startsWith("Notified") ? "warning" : "surface"}>{entry.status}</Badge>
            </li>
          ))}
          {stage !== "join" && stage !== "left" && stage !== "seated" && (
            <li className="flex items-center justify-between gap-3 rounded-md border-[1.5px] border-gold-text bg-background px-4 py-3">
              <span>
                <span className="font-semibold">{position}. {name.trim() || "You"}</span>
                <span className="block text-sm text-ink-muted">
                  Party of {partySize} · quoted {formatMinutes(quotedWait)}
                </span>
              </span>
              <Badge tone="gold">{stage === "ready" ? "Table ready — 10-min hold" : "Waiting"}</Badge>
            </li>
          )}
        </ol>
        <p className="mt-4 text-sm text-ink-muted">
          When a table frees up we text the next party and hold the table for 10 minutes.
          No reply in time and it passes to the next name — fair for everyone in line.
        </p>
      </aside>
    </div>
  );
}
