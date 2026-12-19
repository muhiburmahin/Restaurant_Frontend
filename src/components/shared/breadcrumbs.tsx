import { ChevronRight } from "lucide-react";
import Link from "next/link";
export function Breadcrumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm text-ink-muted">
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-4" aria-hidden />}
          {item.href
            ? <Link href={item.href} className="flex min-h-11 items-center font-medium text-gold-text underline-offset-4 hover:underline">{item.label}</Link>
            : <span aria-current="page" className="flex min-h-11 items-center font-semibold text-ink">{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}
