"use client";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export function AdminHead({ eyebrow, title, line, action }: { eyebrow: string; title: string; line: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold leading-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 text-ink-muted">{line}</p>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function Panel({ title, children, className, action }: { title?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-line bg-surface/60 p-5 shadow-sm sm:p-6", className)}>
      {title && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">{title}</h2>{action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "warn" | "good" }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface/60 p-4 shadow-sm">
      <p className="break-words text-[12.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{label}</p>
      <p className={cn("mt-1 break-words font-display text-[28px] font-semibold leading-none [overflow-wrap:anywhere]", tone === "warn" && "text-warning", tone === "good" && "text-success")}>{value}</p>
      {note && <p className="mt-1.5 break-words text-sm text-ink-muted">{note}</p>}
    </div>
  );
}

export interface FilterTab<T extends string> { id: T; label: string; count: number }
export function FilterTabs<T extends string>({ tabs, value, onChange, label }: {
  tabs: readonly FilterTab<T>[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button key={t.id} type="button" aria-pressed={value === t.id} onClick={() => onChange(t.id)}
          className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
            value === t.id ? "border-secondary bg-secondary text-on-dark" : "border-line bg-surface/60 text-ink hover:border-gold-text")}>
          {t.label}
          <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-bold", value === t.id ? "bg-primary text-on-primary" : "bg-surface text-ink-muted")}>{t.count}</span>
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange, note, ariaLabel }: { label: string; checked: boolean; onChange: (v: boolean) => void; note?: string; ariaLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {note && <p className="text-sm text-ink-muted">{note}</p>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={`${ariaLabel ?? label}: ${checked ? "On" : "Off"}`}
        onClick={() => onChange(!checked)}
        className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-bold",
          checked ? "border-success/50 bg-success/10 text-success" : "border-line bg-surface text-ink-muted")}>
        <span aria-hidden className={cn("relative h-6 w-11 rounded-full transition-colors", checked ? "bg-success" : "bg-line")}>
          <span className={cn("absolute top-0.5 size-5 rounded-full bg-background shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
        </span>
        {checked ? "On" : "Off"}
      </button>
    </div>
  );
}

export type StatusTone =
  | "success" | "warning" | "error" | "info" | "gold" | "surface" | "dark";
const TONES: Record<string, StatusTone> = {
  Confirmed: "success", Seated: "gold", Completed: "dark", Cancelled: "error", Pending: "warning",
  "No-show": "error", New: "info", Preparing: "warning", Ready: "success", Rejected: "error",
  Refunded: "error", Contacted: "info", Quoted: "gold", Booked: "success", Lost: "error",
  published: "success", pending: "warning", flagged: "error", hidden: "surface",
  Paid: "success", Waiting: "warning", Live: "success", "Sold out": "error", Archived: "surface",
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={TONES[status] ?? "surface"}>{status}</Badge>;
}

/** Horizontal bars with value labels — status never colour-alone. */
export function Bars({ rows, format }: {
  rows: readonly { label: string; value: number; note?: string }[];
  format?: (n: number) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{r.label}</span>
            <span className="font-semibold">{format ? format(r.value) : r.value}{r.note ? <span className="ml-2 font-normal text-ink-muted">{r.note}</span> : null}</span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line/50" role="img" aria-label={`${r.label}: ${format ? format(r.value) : r.value}`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Mobile labelled-card cell: column label above value (<640 pattern). */
export function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{label}</p>
      <div className="mt-0.5 break-words font-medium">{children}</div>
    </div>
  );
}

export const thCls = "sticky top-0 bg-surface px-4 py-3 text-left text-[12.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted";
export const tdCls = "px-4 py-3 align-top";

export function downloadCsv(
  filename: string, rows: readonly (readonly (string | number)[])[]
): void {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function focusFirstInvalid(
  errors: Readonly<Record<string, string>>, order: readonly string[],
): void {
  const first = order.find((k) => errors[k]);
  if (first) document.getElementById(first)?.focus();
}

/** Loading / load-error (with retry) / demo-sample strip for wired pages.
 *  Renders nothing once real backend data is on screen. */
export function LoadBanner({ loading, error, isSample, onRetry }: {
  loading: boolean; error: string | null; isSample: boolean; onRetry: () => void;
}) {
  if (error) return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-error/50 bg-error/10 p-4">
      <p className="text-sm font-medium">Could not load live data: {error}</p>
      <button type="button" onClick={onRetry}
        className="inline-flex min-h-11 items-center rounded-md border border-line bg-background px-4 text-sm font-semibold hover:border-gold-text">
        Retry
      </button>
    </div>
  );
  if (loading) return <p role="status" className="text-sm text-ink-muted">Loading…</p>;
  if (isSample) return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
      <Badge tone="info">Sample data</Badge>
      Demo mode — no backend configured, changes stay in this preview.
    </p>
  );
  return null;
}
