import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 42 (2026-12-19 03:30): keyboard focus-order spot check on
 * wizards/modals/drawers. Radix Modal (trap/Esc/opener restore), gallery
 * lightbox, mobile nav Escape, and wizard step-heading focus were
 * already correct. Real defects: result panels replacing a submitted
 * form dropped focus to <body>; the cart drawer's Tab trap let focus
 * escape once a removed row unmounted the focused button; waitlist
 * stage swaps lost focus the same way.
 */
describe("focus order: result panels (batch 42)", () => {
  it("FocusOnMount moves focus to the panel on mount only", () => {
    const src = read("src/components/ui/focus-on-mount.tsx");
    expect(src).toContain("ref.current?.focus(");
    expect(src).toContain("tabIndex={-1}");
    expect(src).toContain("}, []);");
  });

  it("shared SuccessCard focuses itself (catering/private/events/visit/careers/press/loyalty)", () => {
    const src = read("src/features/public-content/shared.tsx");
    expect(src).toContain('<FocusOnMount role="status"');
    expect(src).not.toContain('<div role="status" className="animate-rise');
  });

  it("corporate gift, newsletter, reset-password and login reset-sent panels focus on mount", () => {
    expect(read("src/features/gift-cards/corporate.tsx")).toContain("<FocusOnMount ariaLive=\"polite\"");
    expect(read("src/features/home/newsletter-form.tsx")).toContain('<FocusOnMount role="status"');
    expect(read("src/app/(auth)/reset-password/page.tsx")).toContain('<FocusOnMount className="text-center">');
    expect(read("src/app/(auth)/login/page.tsx")).toContain('<FocusOnMount role="status"');
  });
});

describe("focus order: cart drawer trap (batch 42)", () => {
  const src = read("src/features/cart/cart-drawer.tsx");

  it("Tab recaptures focus that fell outside the modal drawer", () => {
    expect(src).toContain("if (!panelRef.current.contains(document.activeElement))");
    expect(src).toContain("(e.shiftKey ? last : first).focus()");
  });

  it("row removal pulls focus back inside immediately", () => {
    expect(src).toContain("active === document.body");
    expect(src).toContain("}, [items, drawerOpen]);");
  });

  it("trap selector excludes disabled fields", () => {
    expect(src).toContain("input:not([disabled])");
    expect(src).toContain("select:not([disabled])");
    expect(src).toContain("textarea:not([disabled])");
  });
});

describe("focus order: waitlist stages (batch 42)", () => {
  const src = read("src/features/reservations/waitlist-form.tsx");

  it("stage swaps focus the new heading; rejoin focuses the form", () => {
    expect(src).toContain("stageHeadingRef.current?.focus(");
    expect(src).toContain('document.getElementById("name")?.focus()');
    expect(src).toContain("ref={stageHeadingRef} tabIndex={-1}");
  });

  it("auto-expired transition never steals focus", () => {
    expect(src).toContain('stage === "expired") return;');
  });
});

describe("focus order: already-correct surfaces stay pinned (batch 42)", () => {
  it("modal traps, Escapes and restores the opener", () => {
    const src = read("src/components/ui/modal.tsx");
    expect(src).toContain("onCloseAutoFocus");
    expect(src).toContain('aria-modal="true"');
  });

  it("wizards focus the step heading on step change", () => {
    expect(read("src/features/reservations/reservation-wizard.tsx")).toContain("useStepFocus");
    expect(read("src/features/gift-cards/gift-card-wizard.tsx")).toContain("useStepFocus");
    expect(read("src/lib/use-step-focus.ts")).toContain("firstRender");
  });

  it("no positive tabIndex anywhere in src", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith(".tsx")) {
          const text = readFileSync(full, "utf8");
          if (/tabIndex=\{[1-9]/.test(text)) {
            hits.push(path.relative(root, full));
          }
        }
      }
    };
    walk(path.join(root, "src"));
    expect(hits).toEqual([]);
  });
});
