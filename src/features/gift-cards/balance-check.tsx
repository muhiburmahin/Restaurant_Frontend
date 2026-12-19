"use client";

import { useState } from "react";
import { CircleAlert, Wallet } from "lucide-react";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { apiErrorMessage, apiPost } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { centsToDollars } from "@/lib/api/mappers";
import { formatDate, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge, SampleBadge } from "@/components/ui/misc";
import { focusFirstError } from "@/features/reservations/booking";
import type { BalanceValues } from "./schemas";

type BalanceErrors = Partial<Record<keyof BalanceValues, string>>;
/** Backend gift-balance lookup payload. */
interface BalancePayload { code: string }

/** The one known sample card in the demo book. */
const SAMPLE_CARD = {
  code: "EO-GIFT-7301",
  balance: 75,
  history: [
    { type: "Issued", amount: 100, date: "Dec 2, 2026" },
    { type: "Redeemed at dinner", amount: -25, date: "Dec 10, 2026" },
  ],
};

interface BalanceHistoryEntry { type: string; amount: number; date: string }

interface BalanceResult {
  code: string;
  balance: number;
  history: BalanceHistoryEntry[];
  isSample: boolean;
}

export function BalanceCheck() {
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<BalanceErrors>({});
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<BalanceResult | null>(null);

  async function check() {
    // Zod schemas load on first validation, not in the initial bundle.
    const [{ balanceSchema }, { fieldErrors }] = await Promise.all([
      import("./schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const values: BalanceValues = { code };
    const parsed = balanceSchema.safeParse(values);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      setResult(null);
      focusFirstError(errs, ["code"]);
      return;
    }
    const normalized = code.trim().toUpperCase();
    setChecking(true);
    interface BalanceResponse {
      found?: boolean; balance?: number; balanceCents?: number;
      history?: Array<{
        type: string; amount?: number; amountCents?: number;
        date?: string; createdAt?: string;
      }>;
    }
    const fallback: BalanceResponse =
      normalized === SAMPLE_CARD.code
        ? { found: true, balance: SAMPLE_CARD.balance, history: SAMPLE_CARD.history }
        : { found: false, balance: 0, history: [] };
    try {
      const payload: BalancePayload = { code: normalized };
      const { data, isSample } = await apiPost<BalanceResponse>(
        ENDPOINTS.giftBalance, payload, fallback,
      );
      // Backend: unknown code is a 404 error (handled below); a real
      // response carries balanceCents + history[{type,amountCents,createdAt}].
      if (data.found === false) {
        setResult(null);
        setErrors({ code: "We could not find that code — check the digits and try again." });
        focusFirstError({ code: "x" }, ["code"]);
        return;
      }
      setErrors({});
      setResult({
        code: normalized,
        balance: isSample ? (data.balance ?? 0) : centsToDollars(data.balanceCents),
        history: (data.history ?? []).map((h) => ({
          type: h.type,
          amount: isSample ? (h.amount ?? 0) : centsToDollars(h.amountCents),
          date: h.date ?? (h.createdAt ? h.createdAt.slice(0, 10) : ""),
        })),
        isSample,
      });
    } catch (error) {
      setResult(null);
      setErrors({ code: apiErrorMessage(error) });
      focusFirstError({ code: "x" }, ["code"]);
    } finally {
      setChecking(false);
    }
  }

  return (
    <section aria-labelledby="balance-heading" className="rounded-lg border border-line bg-surface/60 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="balance-heading" className="flex items-center gap-2 font-display text-2xl font-semibold">
          <Wallet className="size-6 text-gold-text" aria-hidden /> Check a balance
        </h2>
        <SampleBadge />
      </div>
      <p className="mt-2 max-w-xl text-ink-muted">
        Enter the code from the card or email. Try the sample card{" "}
        <button type="button" className="min-h-11 font-semibold text-gold-text underline-offset-4 hover:underline"
          onClick={() => { setCode(SAMPLE_CARD.code); setErrors({}); }}>
          {SAMPLE_CARD.code}
        </button>{" "}
        to see how it works.
      </p>
      <form
        noValidate
        onSubmit={(e) => { e.preventDefault(); void check(); }}
        className="mt-5 flex flex-wrap items-end gap-3"
      >
        <div className="min-w-56 flex-1 sm:max-w-sm">
          <Field id="code" label="Gift card code" required error={errors.code}>
            <TextInput id="code" value={code} error={errors.code} placeholder="EO-GIFT-0000"
              autoCapitalize="characters" autoComplete="off" spellCheck={false} enterKeyHint="go"
              onChange={(e) => { setCode(e.target.value.toUpperCase()); setErrors({}); }} />
          </Field>
        </div>
        <Button type="submit" loading={checking}>Check balance</Button>
      </form>

      {result && (
        <div className="mt-6 rounded-md bg-background/70 p-5" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold">{result.code}</p>
            <div className="flex items-center gap-2">
              {result.isSample && <SampleBadge />}
              <Badge tone="success">Balance {money(result.balance)}</Badge>
            </div>
          </div>
          <p className="mt-2 font-display text-3xl font-semibold">{money(result.balance)} remaining</p>
          {result.history.length > 0 && (
            <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-[15px]">
              <caption className="sr-only">Gift card history for {result.code}</caption>
              <thead>
                <tr className="border-b border-line text-sm text-ink-muted">
                  <th scope="col" className="py-2 pr-4 font-semibold">Activity</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">Date</th>
                  <th scope="col" className="py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {result.history.map((row, i) => (
                  <tr key={`${row.type}-${i}`} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-4">{row.type}</td>
                    <td className="py-2 pr-4 text-ink-muted">{row.date ? formatDate(row.date) : "—"}</td>
                    <td className="py-2 text-right font-semibold">
                      {row.amount >= 0 ? "+" : "−"}{money(Math.abs(row.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            Partial redemption is fine — whatever is left stays on the card, and it never expires.
          </p>
        </div>
      )}

      <p className="mt-5 flex items-start gap-1.5 text-sm text-ink-muted">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        Lost the PIN or the email? Call us on{" "}
        <a href={RESTAURANT.phoneHref} className="font-semibold text-gold-text underline-offset-4 hover:underline">
          {RESTAURANT.phone}
        </a>{" "}
        with the buyer&apos;s email and we will recover the card for you.
      </p>
    </section>
  );
}
