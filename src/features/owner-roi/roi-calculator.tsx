"use client";
import { Calculator, Eraser, FlaskConical } from "lucide-react";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Card, SampleBadge, SectionHeading } from "@/components/ui/misc";
import { SummaryRow } from "@/features/public-content/shared";
import { formatPercent, moneyExact, round2 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { errMessage, isBackendConfigured } from "@/features/operations/api";
import { calculateRoi, type RoiResultView } from "@/features/reports/api";

const CONFIGURED = isBackendConfigured();

interface Inputs {
  orders: string;
  aov: string;
  commission: string;
  cardFee: string;
  shift: number;
  websiteCost: string;
}

const SAMPLE: Inputs = { orders: "300", aov: "42", commission: "25", cardFee: "2.9", shift: 40, websiteCost: "" };
const CLEARED: Inputs = { orders: "", aov: "", commission: "25", cardFee: "2.9", shift: 40, websiteCost: "" };

function num(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function RoiCalculator() {
  const [inputs, setInputs] = useState<Inputs>(SAMPLE);
  const [isSample, setIsSample] = useState(true);
  const [serverCalc, setServerCalc] = useState<RoiResultView | null>(null);
  const [serverError, setServerError] = useState("");

  type TextInputKey = Exclude<keyof Inputs, "shift">;
  const set = (key: TextInputKey) => (e: ChangeEvent<HTMLInputElement>) => {
    setInputs((prev) => ({ ...prev, [key]: e.target.value }));
    setIsSample(false);
  };

  const errors = useMemo(() => {
    const e: Partial<Record<keyof Inputs, string>> = {};
    const pct = (v: string, label: "commission" | "cardFee") => {
      if (v.trim() === "") return;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 100) e[label] = "Enter a percentage between 0 and 100.";
    };
    if (inputs.orders.trim() !== "" && (!Number.isFinite(Number(inputs.orders)) || Number(inputs.orders) < 0))
      e.orders = "Enter your monthly order count (0 or more).";
    if (inputs.aov.trim() !== "" && (!Number.isFinite(Number(inputs.aov)) || Number(inputs.aov) < 0))
      e.aov = "Enter your average order value in dollars (0 or more).";
    pct(inputs.commission, "commission");
    pct(inputs.cardFee, "cardFee");
    if (inputs.websiteCost.trim() !== "" && (!Number.isFinite(Number(inputs.websiteCost)) || Number(inputs.websiteCost) < 0))
      e.websiteCost = "Enter the monthly website cost from your quote (0 or more), or leave it blank.";
    return e;
  }, [inputs]);

  const calc = useMemo(() => {
    const orderValue = num(inputs.orders) * num(inputs.aov);
    const shiftedValue = orderValue * (inputs.shift / 100);
    const marketplaceCost = shiftedValue * (num(inputs.commission) / 100);
    const directCost = shiftedValue * (num(inputs.cardFee) / 100);
    const savedMonthly = round2(marketplaceCost - directCost);
    const cost = inputs.websiteCost.trim() === "" ? null : num(inputs.websiteCost);
    return {
      orderValue, shiftedValue,
      marketplaceCost: round2(marketplaceCost),
      directCost: round2(directCost),
      savedMonthly,
      savedYearly: round2(savedMonthly * 12),
      cost,
      paybackMonths: cost !== null && cost > 0 && savedMonthly > 0 ? cost / savedMonthly : null,
      netMonthly: cost !== null ? round2(savedMonthly - cost) : null,
    };
  }, [inputs]);

  // Configured mode: figures come from POST /public/roi/calculate
  // (debounced); demo mode keeps the local sample maths.
  useEffect(() => {
    if (!CONFIGURED || Object.keys(errors).length > 0) return;
    if (!(num(inputs.orders) > 0 && num(inputs.aov) > 0)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      calculateRoi(inputs)
        .then((r) => { if (!cancelled) { setServerCalc(r); setServerError(""); } })
        .catch((e) => { if (!cancelled) setServerError(errMessage(e)); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [inputs, errors]);
  const effectiveCalc = CONFIGURED && serverCalc ? serverCalc : calc;

  const maxBar = Math.max(effectiveCalc.marketplaceCost, effectiveCalc.directCost, 1);
  const hasInputs = num(inputs.orders) > 0 && num(inputs.aov) > 0;

  return (
    <div className="grid items-start gap-10 lg:grid-cols-2">
      <div>
        <div className="flex flex-col items-start gap-3">
          <SectionHeading eyebrow="Your numbers" title="What the marketplace takes"
            line="Direct orders carry 0% marketplace commission — you only pay standard card fees. See what shifting orders direct could be worth." />
          {isSample && <SampleBadge />}
        </div>
        <Card className="mt-8 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="roi-orders" label="Marketplace orders / month" required error={errors.orders}>
              <TextInput id="roi-orders" type="number" inputMode="numeric" min={0} value={inputs.orders}
                onChange={set("orders")} error={errors.orders} placeholder="e.g. 300" />
            </Field>
            <Field id="roi-aov" label="Average order value ($)" required error={errors.aov}>
              <TextInput id="roi-aov" type="number" inputMode="decimal" min={0} step="0.01" value={inputs.aov}
                onChange={set("aov")} error={errors.aov} placeholder="e.g. 42" />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="roi-commission" label="Marketplace commission %" required error={errors.commission}
              hint="Sample default 25% — use your contract rate.">
              <TextInput id="roi-commission" type="number" inputMode="decimal" min={0} max={100} step="0.1"
                value={inputs.commission} onChange={set("commission")} error={errors.commission} />
            </Field>
            <Field id="roi-card" label="Card fee % (direct orders)" required error={errors.cardFee}
              hint="Sample default 2.9% — your payment provider's rate.">
              <TextInput id="roi-card" type="number" inputMode="decimal" min={0} max={100} step="0.1"
                value={inputs.cardFee} onChange={set("cardFee")} error={errors.cardFee} />
            </Field>
          </div>
          <div>
            <label htmlFor="roi-shift" className="text-sm font-semibold">
              Share of orders you shift direct <span aria-hidden className="text-error">*</span>
            </label>
            <div className="mt-2 flex items-center gap-4">
              <input id="roi-shift" type="range" min={0} max={100} step={1} value={inputs.shift}
                aria-describedby="roi-shift-value"
                onChange={(e) => { setInputs((p) => ({ ...p, shift: Number(e.target.value) })); setIsSample(false); }}
                className="min-h-11 flex-1 accent-[#7a5a1e]" />
              <span className="flex items-center gap-1">
                <TextInput id="roi-shift-value" type="number" inputMode="numeric" min={0} max={100}
                  aria-label="Share of orders shifted direct, percent"
                  value={inputs.shift}
                  onChange={(e) => {
                    const n = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                    setInputs((p) => ({ ...p, shift: n }));
                    setIsSample(false);
                  }}
                  className="w-20 text-center" />
                <span className="font-semibold">%</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              Be honest with yourself — regulars shift first; marketplace discovery still has value.
            </p>
          </div>
          <Field id="roi-cost" label="Monthly website cost ($)" optional error={errors.websiteCost}
            hint="Leave blank until you have a quote — payback only shows when this is filled.">
            <TextInput id="roi-cost" type="number" inputMode="decimal" min={0} step="0.01"
              value={inputs.websiteCost} onChange={set("websiteCost")} error={errors.websiteCost}
              placeholder="Enter your quote — we don't invent a price" />
          </Field>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button variant="secondary" onClick={() => { setInputs(SAMPLE); setIsSample(true); }}>
              <FlaskConical className="size-4" aria-hidden /> Load sample
            </Button>
            <Button variant="ghost" onClick={() => { setInputs(CLEARED); setIsSample(false); }}>
              <Eraser className="size-4" aria-hidden /> Clear
            </Button>
          </div>
        </Card>
      </div>

      <div aria-live="polite">
        <SectionHeading eyebrow="The maths" title="Saved, if orders shift" />
        <Card className="mt-8">
          {serverError && (
            <p role="alert" className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
              Live calculation unavailable: {serverError} Showing the local estimate.
            </p>
          )}
          {!hasInputs ? (
            <div className="py-6 text-center">
              <Calculator className="mx-auto size-10 text-gold-text" aria-hidden />
              <p className="mt-3 font-display text-2xl font-semibold">Enter your orders to see the numbers</p>
              <p className="mx-auto mt-2 max-w-sm text-ink-muted">
                Monthly marketplace orders and average order value are all it takes.
                Or load the sample to see how it works.
              </p>
            </div>
          ) : (
            <>
              <SummaryRow label="Monthly marketplace order value" value={moneyExact(effectiveCalc.orderValue)} />
              <SummaryRow label={`Value shifted direct (${formatPercent(inputs.shift, 2)})`} value={moneyExact(effectiveCalc.shiftedValue)} />
              <SummaryRow label={`Marketplace commission on shifted orders (${formatPercent(Number(inputs.commission) || 0, 2)})`}
                value={moneyExact(effectiveCalc.marketplaceCost)} />
              <SummaryRow label={`Card fees on direct orders (${formatPercent(Number(inputs.cardFee) || 0, 2)})`}
                value={`− ${moneyExact(effectiveCalc.directCost)}`} />
              <SummaryRow strong label="Estimated saved / month" value={moneyExact(effectiveCalc.savedMonthly)} />
              <SummaryRow label="Estimated saved / year" value={moneyExact(effectiveCalc.savedYearly)} />
              {effectiveCalc.cost !== null && effectiveCalc.netMonthly !== null && (
                <SummaryRow label="After your monthly website cost" value={moneyExact(effectiveCalc.netMonthly)} />
              )}

              <div className="mt-6 space-y-4">
                {[
                  { label: "Marketplace cost on shifted orders", value: effectiveCalc.marketplaceCost, cls: "bg-error/70" },
                  { label: "Direct cost (card fees only, 0% marketplace commission)", value: effectiveCalc.directCost, cls: "bg-success" },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div className="flex items-baseline justify-between gap-4 text-sm">
                      <span className="font-medium">{bar.label}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{moneyExact(bar.value)}/mo</span>
                    </div>
                    <div className="mt-1.5 h-4 overflow-hidden rounded-full bg-surface" aria-hidden>
                      <div className={cn("h-full rounded-full transition-all duration-300", bar.cls)}
                        style={{ width: `${Math.max(1.5, (bar.value / maxBar) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {effectiveCalc.savedMonthly <= 0 ? (
                <p role="note" className="mt-6 rounded-md border border-warning/50 bg-warning/10 px-4 py-3 font-medium text-warning">
                  At these numbers, shifting saves {moneyExact(effectiveCalc.savedMonthly)} a month —
                  nothing, or less than nothing. That happens when commission is low, card fees
                  are high, or too few orders shift. The honest answer is: don&apos;t buy a
                  website for savings alone until your numbers say otherwise.
                </p>
              ) : effectiveCalc.paybackMonths !== null ? (
                <p role="note" className="mt-6 rounded-md border border-success/50 bg-success/10 px-4 py-3 font-medium">
                  At {moneyExact(effectiveCalc.cost ?? 0)}/month, estimated savings cover the website
                  cost in about{" "}
                  <strong>{effectiveCalc.paybackMonths < 1 ? "under a month" : `${effectiveCalc.paybackMonths.toFixed(1)} months`}</strong>{" "}
                  of shifted orders — if the shift actually happens.
                </p>
              ) : effectiveCalc.cost !== null ? (
                <p role="note" className="mt-6 rounded-md border border-warning/50 bg-warning/10 px-4 py-3 font-medium text-warning">
                  With no positive saving at these numbers, there is no payback period to show.
                </p>
              ) : null}
            </>
          )}
        </Card>

        <Card className="mt-5">
          <h3 className="font-display text-xl font-semibold">How this is calculated</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-ink-muted">
            <li>Monthly order value = orders × average order value.</li>
            <li>Shifted value = monthly order value × shift %.</li>
            <li>Saved = (shifted value × commission %) − (shifted value × card fee %).</li>
            <li>The base excludes tax, tips, delivery fees and gift-card redemption.</li>
            <li>Direct orders carry <strong className="text-ink">0% marketplace commission</strong> — card fees still apply.</li>
          </ul>
          <p className="mt-4 text-[15px] text-ink-muted">
            This is an estimate from your inputs, not a promise. Savings depend on how many
            guests actually order direct, your real commission contract, and your card rates.
            Nobody can guarantee your savings — be wary of anyone who does.
          </p>
        </Card>
      </div>
    </div>
  );
}
