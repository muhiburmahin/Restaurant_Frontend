// No hooks/browser APIs at module level: intentionally NOT "use client" so
// PageHero renders on the server; interactive pieces (FilterChips/Stepper/
// submitEnquiry) are only imported by client components, which bundle them.
import { CircleCheck, Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { apiPost } from "@/lib/api/client";
import { confirmationCode } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FocusOnMount } from "@/components/ui/focus-on-mount";
import { BoundButton } from "@/components/ui/bound-button";

/** Shared building blocks for the public content pages (Area C). */

export function PageHero({ eyebrow, title, line, children }: {
  eyebrow: string; title: string; line?: string; children?: ReactNode;
}) {
  return (
    <section className="on-dark bg-secondary text-on-dark">
      <div className="container-x py-14 sm:py-20">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold leading-tight sm:text-5xl">{title}</h1>
        {line && <p className="mt-4 max-w-2xl text-lg text-on-dark/80">{line}</p>}
        {children && <div className="mt-6 flex flex-wrap items-center gap-3">{children}</div>}
      </div>
    </section>
  );
}

export interface ChipOption<T extends string = string> {
  id: T; label: string; count: number;
}

export function FilterChips<T extends string>({ label, options, value, onChange }: {
  label: string; options: ChipOption<T>[]; value: T; onChange: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button key={o.id} type="button" aria-pressed={active} onClick={() => onChange(o.id)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 py-2 text-sm font-semibold transition-colors",
              active
                ? "border-secondary bg-secondary text-on-dark"
                : "border-line bg-surface/60 text-ink hover:border-gold-text",
            )}>
            {o.label}
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold",
              active ? "bg-primary text-on-primary" : "bg-surface text-ink-muted")}>
              {o.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ id, label, value, min, max, onChange, error }: {
  id: string; label: string; value: number; min: number; max: number;
  onChange: (n: number) => void; error?: string;
}) {
  const btn = "flex min-h-11 min-w-11 items-center justify-center rounded-full border-[1.5px] border-line bg-surface/60 text-ink transition-colors hover:border-gold-text aria-disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <BoundButton className={btn} aria-label={`Decrease ${label}`}
        atBound={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus className="size-4" aria-hidden />
      </BoundButton>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} value={value}
        aria-label={label} aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => {
          const n = Number(e.target.value);
          onChange(Number.isFinite(n) ? n : min);
        }}
        className={cn("min-h-11 w-20 rounded-input border bg-surface px-2 py-2 text-center text-base font-semibold text-ink",
          error ? "border-error" : "border-line")} />
      <BoundButton className={btn} aria-label={`Increase ${label}`}
        atBound={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus className="size-4" aria-hidden />
      </BoundButton>
    </div>
  );
}

export function SuccessCard({ code, title, line, children }: {
  code?: string; title: string; line: string; children?: ReactNode;
}) {
  return (
    <FocusOnMount role="status" className="animate-rise rounded-lg border border-success/50 bg-success/10 p-6 sm:p-8">
      <CircleCheck className="size-10 text-success" aria-hidden />
      <h3 className="mt-3 font-display text-2xl font-semibold">{title}</h3>
      {code && (
        <p className="mt-2 text-lg">
          Your reference: <strong className="rounded-md bg-surface px-2.5 py-1 font-mono text-base tracking-wide">{code}</strong>
        </p>
      )}
      <p className="mt-2 max-w-xl text-ink-muted">{line}</p>
      {children && <div className="mt-5 flex flex-wrap gap-3">{children}</div>}
    </FocusOnMount>
  );
}

export function SummaryRow({ label, value, strong, muted }: {
  label: ReactNode; value: string; strong?: boolean; muted?: boolean;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-1.5",
      strong && "border-t border-line pt-3 text-lg font-bold",
      muted && "text-ink-muted")}>
      <span>{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

/** Move focus to the first invalid field inside a form after validation. */
export function focusFirstInvalid(container: HTMLElement | null) {
  requestAnimationFrame(() => {
    container?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  });
}

/**
 * Submit to the API and return the backend reference code
 * ({ reference } on enquiries/events/careers, { code } on contact).
 * Demo mode (no backend configured) returns the labelled fallback
 * reference; with a backend configured, real errors THROW ApiError
 * for the caller to surface — sample success is never faked.
 */
export async function submitEnquiry<TBody extends object>(
  path: string, body: TBody, prefix: string,
): Promise<string> {
  const fallback = { code: confirmationCode(prefix) };
  const { data } = await apiPost<unknown>(path, body, fallback);
  const record: Record<string, unknown> =
    data && typeof data === "object" && !Array.isArray(data) ? { ...data } : {};
  const reference = typeof record.reference === "string" ? record.reference : "";
  const code = typeof record.code === "string" ? record.code : "";
  return reference || code || fallback.code;
}
