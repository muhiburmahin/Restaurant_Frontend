import type { ReactNode } from "react";
import { SampleBadge } from "@/components/ui/misc";
export function PageHeader({ eyebrow, title, line, sample, action }:
  { eyebrow?: string; title: string; line?: string; sample?: boolean; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1 font-display text-3xl font-semibold sm:text-4xl">{title}</h1>
        {line && <p className="mt-2 max-w-2xl text-ink-muted">{line}</p>}
      </div>
      <div className="flex items-center gap-2">{sample && <SampleBadge />}{action}</div>
    </div>
  );
}
