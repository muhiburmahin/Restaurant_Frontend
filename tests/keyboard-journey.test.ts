import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/**
 * QA batch 32 (2026-12-18 22:30): keyboard-only full journey on the
 * production build (home -> menu -> dish modal -> cart -> checkout,
 * reservations wizard, login, dashboard; 390px + 1440px spot).
 * Three defects found in the browser and fixed; these guards keep
 * them from regressing. Browser evidence: qa-batch32-keyboard/
 * (qa.mjs/qa2.mjs/qa3.mjs, metrics*.json, screenshots).
 */
describe("keyboard journey audit guards", () => {
  it("mobile menu Escape returns focus to the menu button", () => {
    const navbar = read("src/components/shared/navbar.tsx");
    // Focused menu link unmounts on close; focus must not drop to body.
    expect(navbar).toContain("menuButtonRef.current?.focus()");
    expect(navbar).toContain("ref={menuButtonRef}");
  });

  it("order bag aria-label uses singular for one item", () => {
    const navbar = read("src/components/shared/navbar.tsx");
    expect(navbar).toContain('item${count === 1 ? "" : "s"}');
    expect(navbar).not.toContain("${count} items");
  });

  it("auth shell has a skip link targeting #main like the other shells", () => {
    const auth = read("src/app/(auth)/layout.tsx");
    expect(auth).toContain('href="#main"');
    expect(auth).toContain('id="main"');
    expect(auth).toContain("tabIndex={-1}");
  });

  it("cart drawer does not restore focus when closing via a link", () => {
    const drawer = read("src/features/cart/cart-drawer.tsx");
    // Navigating closes (checkout/menu/dish) must not drop the
    // keyboard user on the bag button of the new page.
    expect(drawer).toContain("if (!navigatingRef.current) previouslyFocused?.focus?.()");
    expect(drawer.match(/navigatingRef\.current = true/g)).toHaveLength(3);
  });
});
