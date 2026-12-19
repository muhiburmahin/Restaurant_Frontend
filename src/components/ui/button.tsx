// No hooks/browser APIs: intentionally NOT "use client" so server pages
// render buttons without shipping this module; client importers still bundle it.
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ButtonHTMLAttributes, MouseEvent, MouseEventHandler, ReactNode } from "react";
import { LinkPending } from "@/components/shared/link-pending";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full font-semibold transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-60",
  {
    variants: {
      variant: {
        primary: "bg-primary text-on-primary hover:bg-primary-hover hover:-translate-y-px hover:shadow-card-hover active:translate-y-0 active:scale-[0.98]",
        secondary: "border-[1.5px] border-secondary bg-transparent text-ink hover:bg-secondary hover:text-on-dark active:scale-[0.98]",
        secondaryDark: "border-[1.5px] border-on-dark/70 bg-transparent text-on-dark hover:bg-on-dark hover:text-secondary active:scale-[0.98]",
        ghost: "text-gold-text underline-offset-4 hover:underline",
        ghostDark: "text-primary-on-dark underline-offset-4 hover:underline",
        destructive: "bg-error text-on-status hover:brightness-110",
      },
      size: {
        sm: "min-h-11 px-4 py-2 text-sm",
        md: "min-h-12 px-7 py-3 text-[15px]",
        lg: "min-h-14 px-9 py-4 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
type V = VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, loading, children, disabled, onClick, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & V & { loading?: boolean }) {
  // Batch 44: never native-disable. A focused submit/action button that
  // disables itself while busy (or at a bound) drops keyboard focus to
  // <body>. aria-disabled keeps it focusable and announced unavailable;
  // the click guard makes activation a no-op, which also blocks implicit
  // form submission (Enter in a field fires click on the submit button),
  // so no per-form busy guard is needed to prevent double-submit.
  const unavailable = Boolean(disabled || loading);
  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    if (unavailable) { e.preventDefault(); return; }
    onClick?.(e);
  }
  return (
    <button
      className={cn(buttonVariants({ variant, size }),
        unavailable && "pointer-events-none cursor-not-allowed opacity-60",
        className)}
      aria-disabled={unavailable || undefined}
      aria-busy={loading || undefined}
      onClick={handleClick}
      {...props}
    >
      {loading && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
      {loading ? "Please wait…" : children}
    </button>
  );
}

export interface ButtonLinkProps extends V {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

export function ButtonLink({ href, className, variant, size, children, onClick }:
  ButtonLinkProps) {
  return <Link href={href} onClick={onClick} className={cn(buttonVariants({ variant, size }), className)}>{children}<LinkPending /></Link>;
}
export { buttonVariants };
