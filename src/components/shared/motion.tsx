"use client";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Lightweight GPU-accelerated scroll reveal (< 1 KB).
 * Progressive enhancement: elements start visible in SSR/no-JS and only
 * animate in once IntersectionObserver attaches in the browser.
 */
export function ScrollReveal({
  children,
  className,
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "hidden" | "visible">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      return;
    }
    // Schedule hidden->visible via observer without synchronous setState flash
    let active = true;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && active) {
            setState("visible");
            obs.disconnect();
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -32px 0px" },
    );
    const raf = requestAnimationFrame(() => {
      if (active) setState("hidden");
      obs.observe(el);
    });
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      obs.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      data-reveal={state === "idle" ? undefined : state}
      style={delayMs > 0 ? { transitionDelay: `${Math.min(delayMs, 360)}ms` } : undefined}
      className={cn("eo-reveal", className)}
    >
      {children}
    </div>
  );
}

/**
 * Floating back-to-top button that fades in after scrolling past the hero.
 * 44x44px touch target, hidden on print, respects prefers-reduced-motion.
 */
export function BackToTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 520);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      }}
      aria-label="Back to top"
      className={cn(
        "fixed bottom-20 right-4 z-40 inline-flex size-11 items-center justify-center rounded-full border border-line bg-secondary/90 text-on-dark shadow-md backdrop-blur-sm transition-all duration-200 hover:bg-primary hover:text-on-primary active:scale-95 sm:bottom-6 sm:right-6",
        show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0",
      )}
    >
      <ArrowUp className="size-4" aria-hidden />
    </button>
  );
}
