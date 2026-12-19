import type { ReactNode } from "react";
import { clampRating, formatRating } from "@/lib/format";
import { cn } from "@/lib/utils";

export type BadgeTone =
  | "surface" | "gold" | "dark" | "success" | "warning" | "error" | "info";

export function Badge({ children, tone = "surface", className }:
  { children: ReactNode; tone?: BadgeTone; className?: string }) {
  const tones: Record<BadgeTone, string> = {
    surface: "bg-surface text-ink border border-line",
    gold: "bg-primary text-on-primary",
    dark: "bg-secondary text-on-dark",
    success: "bg-success/10 text-success border border-success/40",
    warning: "bg-warning/10 text-warning border border-warning/40",
    error: "bg-error/10 text-error border border-error/40",
    info: "bg-info/10 text-info border border-info/40",
  };
  return <span className={cn("inline-flex max-w-full items-center gap-1 break-words rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold [overflow-wrap:anywhere]", tones[tone], className)}>{children}</span>;
}

export function SampleBadge({ className, onDark }: { className?: string; onDark?: boolean }) {
  if (onDark) {
    return (
      <span className={cn(
        "inline-flex items-center gap-1 rounded-full border border-on-dark/50 bg-on-dark/15 px-2.5 py-0.5 text-[12.5px] font-semibold text-on-dark",
        className,
      )}>Sample data</span>
    );
  }
  return <Badge tone="info" className={cn("sample-badge", className)}>Sample data</Badge>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-surface/60 p-6 shadow-sm", className)}>{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton", className)} />;
}

export function EmptyState({ icon, title, line, action, headingLevel = 3 }:
  { icon: ReactNode; title: string; line: string; action?: ReactNode; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line px-6 py-12 text-center">
      <div className="text-gold-text">{icon}</div>
      <Heading className="font-display text-xl font-semibold">{title}</Heading>
      <p className="max-w-md text-ink-muted">{line}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function SectionHeading({ eyebrow, title, line, dark, align = "left" }:
  { eyebrow?: string; title: string; line?: string; dark?: boolean; align?: "left" | "center" }) {
  return (
    <div className={cn("max-w-2xl", align === "center" && "mx-auto text-center")}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h2 className={cn("mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl", dark && "text-on-dark")}>{title}</h2>
      {line && <p className={cn("mt-3 text-lg", dark ? "text-on-dark/80" : "text-ink-muted")}>{line}</p>}
    </div>
  );
}

export function Stars({ rating, label }: { rating: number; label?: string }) {
  const clamped = clampRating(rating);
  return (
    <span role="img" aria-label={label ?? `Rated ${formatRating(clamped)} out of 5`} className="inline-flex items-center gap-0.5 text-gold-text">
      {[1, 2, 3, 4, 5].map((i) => {
        // Fractional fill: 4.7 fills 70% of the fifth star instead of
        // rounding up to a misleading full five (batch 55).
        const fillPct = Math.min(1, Math.max(0, clamped - (i - 1))) * 100;
        const star = (fill: string) => (
          <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill={fill} stroke="currentColor" strokeWidth="1.75" aria-hidden>
            <path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.3l-5.8 3 1.1-6.4L2.6 9.3l6.5-.9z" />
          </svg>
        );
        return (
          <span key={i} className="relative inline-flex size-4">
            {star("none")}
            {fillPct > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fillPct}%` }}>
                {star("currentColor")}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
