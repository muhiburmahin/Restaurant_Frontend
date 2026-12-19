import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectInput, TextArea, TextInput } from "@/components/ui/field";

/**
 * QA batch 39 (2026-12-19 02:00): form autocomplete / inputMode sweep.
 * Defects pinned here: email/tel/url/search/number fields opened the
 * plain keyboard (no inputMode anywhere except a few hand-set fields);
 * no field carried a `name`, so password managers/autofill had only the
 * id to key off; machine-read values could be auto-capitalised; the
 * events demo card fields had no cc-* tokens; other people's details
 * (gift recipient, dashboard guest/supplier/staff, press media contact,
 * restaurant profile) carried the signed-in user's own autofill tokens
 * (name/email/tel/street-address) or none; dashboard search boxes were
 * plain text inputs; promo/gift codes had no autoComplete="off".
 */
const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(TextInput, props));

describe("TextInput keyboard/autofill defaults", () => {
  it("derives inputMode from type and defaults name to id", () => {
    expect(render({ id: "email", type: "email", autoComplete: "email" }))
      .toContain('name="email"');
    expect(render({ id: "email", type: "email", autoComplete: "email" }))
      .toContain('inputMode="email"');
    expect(render({ id: "phone", type: "tel", autoComplete: "tel" }))
      .toContain('inputMode="tel"');
    expect(render({ id: "site", type: "url" })).toContain('inputMode="url"');
    expect(render({ id: "qty", type: "number" })).toContain('inputMode="numeric"');
    expect(render({ id: "price", type: "number", step: "0.01" }))
      .toContain('inputMode="decimal"');
  });

  it("search fields get the search keyboard and return key", () => {
    const html = render({ id: "q", type: "search", autoComplete: "off" });
    expect(html).toContain('inputMode="search"');
    expect(html).toContain('enterKeyHint="search"');
  });

  it("machine-read values are not auto-capitalised or spell-checked", () => {
    for (const props of [
      { id: "email", type: "email", autoComplete: "email" },
      { id: "pw", type: "password", autoComplete: "current-password" },
      { id: "card", autoComplete: "cc-number", inputMode: "numeric" },
      { id: "code", autoComplete: "one-time-code" },
      { id: "zip", autoComplete: "postal-code", inputMode: "numeric" },
    ]) {
      const html = render(props);
      expect(html, props.id).toContain('autoCapitalize="none"');
      expect(html, props.id).toContain('spellCheck="false"');
    }
    // Ordinary prose fields keep the platform defaults.
    const name = render({ id: "name", autoComplete: "name" });
    expect(name).not.toContain("autoCapitalize");
    expect(name).not.toContain("spellCheck");
  });

  it("explicit props always win over the defaults", () => {
    const html = render({
      id: "fee", name: "room-fee", type: "number", inputMode: "decimal",
      enterKeyHint: "done", autoCapitalize: "characters", spellCheck: true,
    });
    expect(html).toContain('name="room-fee"');
    expect(html).toContain('inputMode="decimal"');
    expect(html).toContain('enterKeyHint="done"');
    expect(html).toContain('autoCapitalize="characters"');
    expect(html).toContain('spellCheck="true"');
  });

  it("select and textarea also default name to id", () => {
    expect(renderToStaticMarkup(createElement(SelectInput, { id: "area" })))
      .toContain('name="area"');
    expect(renderToStaticMarkup(createElement(TextArea, { id: "note" })))
      .toContain('name="note"');
  });
});

describe("per-form autocomplete purposes (WCAG 1.3.5)", () => {
  it("own profile email is identified; gift code is not autofilled", () => {
    const account = read("src/app/(account)/account/page.tsx");
    expect(account).toContain('id="profile-email" type="email" autoComplete="email"');
    expect(account).toContain('id="gift-code" autoComplete="off"');
  });

  it("other people's details never take the user's autofill tokens", () => {
    const cases: Array<[string, string[]]> = [
      ["src/features/gift-cards/gift-card-wizard.tsx",
        ['id="recipientName" autoComplete="off"',
         'id="recipientEmail" type="email" autoComplete="off"',
         'id="recipientEmailConfirm" type="email" autoComplete="off"']],
      ["src/app/(dashboard)/dashboard/reservations/page.tsx",
        ['id="guestName" autoComplete="off"',
         'id="guestPhone" type="tel" autoComplete="off"',
         'id="guestEmail" type="email" autoComplete="off"']],
      ["src/app/(dashboard)/dashboard/staff/page.tsx",
        ['id="invite-email" type="email" autoComplete="off"',
         'id="edit-name" autoComplete="off"',
         'id="edit-phone" type="tel" autoComplete="off"']],
      ["src/features/content/content-slots-editor.tsx",
        ['id="press-media-name" autoComplete="off"',
         'id="press-media-email" type="email" autoComplete="off"',
         'id="press-media-phone" type="tel" autoComplete="off"']],
      ["src/app/(dashboard)/dashboard/content/page.tsx",
        ['id="profile-name" autoComplete="organization"',
         'id="profile-phone" type="tel" autoComplete="off"',
         'id="profile-email" type="email" autoComplete="off"',
         'id="profile-address" autoComplete="off"']],
      ["src/app/(dashboard)/dashboard/operations/page.tsx",
        ['id="sup-name" autoComplete="organization"',
         'id="sup-contact" autoComplete="off"',
         'id="sup-email" type="email" autoComplete="off"',
         'id="sup-phone" type="tel" autoComplete="off"',
         'id="promo-code" autoComplete="off"']],
    ];
    for (const [file, needles] of cases) {
      const src = read(file);
      for (const needle of needles) expect(src, `${file} ${needle}`).toContain(needle);
    }
  });

  it("card fields carry cc-* tokens everywhere, incl. the events demo", () => {
    const events = read("src/features/events/events-board.tsx");
    for (const token of ["cc-number", "cc-exp", "cc-csc"]) {
      expect(events).toContain(`autoComplete="${token}"`);
    }
    for (const file of [
      "src/features/checkout/checkout-form.tsx",
      "src/features/gift-cards/gift-card-wizard.tsx",
      "src/features/reservations/reservation-wizard.tsx",
    ]) {
      const src = read(file);
      for (const token of ["cc-number", "cc-exp", "cc-csc"]) {
        expect(src, `${file} ${token}`).toContain(`autoComplete="${token}"`);
      }
    }
  });

  it("search boxes are type=search with autocomplete off", () => {
    const cases: Array<[string, string]> = [
      ["src/app/(dashboard)/dashboard/customers/page.tsx", 'id="customer-search" type="search" autoComplete="off"'],
      ["src/app/(dashboard)/dashboard/menu-management/page.tsx", 'id="menu-search" type="search" autoComplete="off"'],
      ["src/app/(dashboard)/dashboard/settings/page.tsx", 'id="settings-search" type="search" autoComplete="off"'],
      ["src/features/dashboard/data-table.tsx", 'type="search" autoComplete="off"'],
      ["src/features/faq/faq-explorer.tsx", 'id="faq-search" name="faq-search" type="search" autoComplete="off" inputMode="search" enterKeyHint="search"'],
      ["src/app/not-found.tsx", 'id="nf-search" name="q" type="search" autoComplete="off"'],
    ];
    for (const [file, needle] of cases) expect(read(file), file).toContain(needle);
    expect(read("src/features/menu/menu-browser.tsx")).toContain('enterKeyHint="search"');
  });

  it("codes are autocomplete-off; single-purpose forms hint the return key", () => {
    expect(read("src/features/checkout/checkout-form.tsx"))
      .toContain('id="checkout-promo" autoComplete="off"');
    expect(read("src/features/checkout/checkout-form.tsx"))
      .toContain('id="checkout-gift" autoComplete="off"');
    expect(read("src/features/home/newsletter-form.tsx")).toContain('enterKeyHint="send"');
    expect(read("src/features/gift-cards/balance-check.tsx")).toContain('enterKeyHint="go"');
    expect(read("src/features/orders/track-form.tsx")).toContain('enterKeyHint="go"');
  });

  it("money fields in the enquiry quote builder use the decimal keyboard", () => {
    const src = read("src/app/(dashboard)/dashboard/enquiries/page.tsx");
    expect(src).toContain('type="number" inputMode="decimal" step="0.01"');
  });
});
