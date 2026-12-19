/**
 * Admin-editable content slots for the Press, Privacy and Terms pages —
 * zod-free core (types, storage read, merge/fallback resolvers).
 *
 * QA batch 36 (2026-12-19): split from content-slots.ts so the public
 * /press, /privacy and /terms routes no longer ship the ~53KB zod chunk
 * in their initial JS just to resolve admin content. The zod schemas and
 * the exact-field-error write path stay in content-slots.ts (dashboard
 * only); parseContentSlots below is a hand parser preserving the zod
 * schemas' accept/reject + trim semantics section by section, pinned
 * against the schemas as oracle in tests/content-slots-core.test.ts.
 *
 * Sample-mode persistence follows the cart pattern (src/features/cart):
 * one versioned localStorage key, read after mount, corrupted data falls
 * back to empty. Sections the admin has never saved render the shipped
 * approved defaults (DEFAULT_CONTENT_SLOTS, owner-approved 2026-12-19,
 * bracketed owner placeholders kept verbatim — nothing invented);
 * admin saves in Dashboard → Content and backend content override them.
 *
 * With a backend configured, Dashboard → Content saves these slots to
 * content-blocks (PRESS/press-slots, PRIVACY/legal, TERMS/legal, JSON in
 * the block `data` field). Demo mode persists in this browser only.
 */
import { isRealISODate, todayISO } from "@/lib/format";

export const CONTENT_SLOTS_STORAGE_KEY = "ember-oak-content-slots-v1";
export const CONTENT_SLOTS_EVENT = "ember-oak-content-slots-changed";

export interface PressItem {
  id: number;
  outlet: string;
  headline: string;
  quote: string;
  date: string;
  url: string;
  published: boolean;
}
export interface AwardItem {
  id: number;
  name: string;
  body: string;
  year: string;
  published: boolean;
}
export interface PressContent {
  intro: string;
  mediaContactName: string;
  mediaContactEmail: string;
  mediaContactPhone: string;
  factOpened: string;
  factSeats: string;
  items: PressItem[];
  awards: AwardItem[];
}
export interface LegalContent {
  body: string;
  lastUpdated: string;
}
export interface ContentSlots {
  press: PressContent;
  privacy: LegalContent;
  terms: LegalContent;
}
/** Field errors keyed by "section.field" (items use "press.items.0.outlet"). */
export type ContentSlotErrors = Record<string, string>;

export const EMPTY_CONTENT_SLOTS: ContentSlots = {
  press: {
    intro: "", mediaContactName: "", mediaContactEmail: "", mediaContactPhone: "",
    factOpened: "", factSeats: "", items: [], awards: [],
  },
  privacy: { body: "", lastUpdated: "" },
  terms: { body: "", lastUpdated: "" },
};

/**
 * Shipped default Press / Privacy / Terms copy, approved by the owner
 * 2026-12-19 and installed as the out-of-the-box demo content.
 * Bracketed placeholders are deliberate: no award, coverage, opened
 * year, seat count, legal entity, email, jurisdiction or retention
 * period is invented — a real owner completes those in
 * Dashboard → Content before client go-live. Press media contact,
 * opened and seats stay empty (honest placeholders on the page).
 * Admin saves and backend content override these defaults
 * (see withDefaultContentSlots).
 */
export const DEFAULT_CONTENT_SLOTS: ContentSlots = {
  press: {
    intro:
      "Ember & Oak is a wood-fired restaurant built around seasonal cooking, warm hospitality and a dining room designed for lingering. This page collects the details journalists and partners most often ask for. For interviews, photography, filming or event enquiries, please contact our media contact below and we will reply as soon as we can.",
    mediaContactName: "", mediaContactEmail: "", mediaContactPhone: "",
    factOpened: "", factSeats: "", items: [], awards: [],
  },
  privacy: {
    lastUpdated: "2026-12-19",
    body: `## Who we are
Ember & Oak is operated by [LEGAL ENTITY NAME], [REGISTERED ADDRESS]. For privacy questions, contact us at [PRIVACY EMAIL]. We are responsible for the personal data described in this policy.

## What we collect
When you book a table, join the waitlist, order food, buy a gift card, join Ember Rewards or send us an enquiry, we collect the details you give us, such as your name, phone number, email address if you provide one, booking and order details, and the contents of your message. We also collect limited technical data needed to run and secure the site, such as device, browser and log information. Fields marked optional can be left blank; we only require what we need to complete your booking or order.

## Why we use it
We use your data to take and manage reservations, waitlist places and orders, deliver gift cards, run the loyalty programme, reply to enquiries, take payment, prevent fraud and abuse, and meet our legal and accounting obligations. We send marketing only where you have agreed to receive it, and you can withdraw that agreement at any time.

## Cookies
This site uses essential storage to keep your cart, booking, sign-in and display preferences working. If we add analytics or marketing cookies, we will list them here by name and purpose and ask for your consent before setting them, where the law requires it.

## Who we share it with
We share data only where needed to run the restaurant: payment providers to process payment, platform and hosting providers who run this site on our behalf, and delivery partners where you ask for delivery. We do not sell your personal data. [OWNER TO CONFIRM: name processor categories and any data transfers outside your country.]

## How long we keep it
We keep booking, order and enquiry records only as long as needed for the purpose they were collected for and for tax, accounting and dispute records. [OWNER TO CONFIRM: exact retention periods for bookings, orders, loyalty accounts and enquiries.] Loyalty account data is kept while your account is active.

## Your rights
Depending on where you live, you may have the right to access, correct, delete or move your personal data, to object to or restrict some uses, and to complain to your local data protection regulator. To use any of these rights, contact [PRIVACY EMAIL]. We will respond within the time the law allows.

## Changes to this policy
We may update this policy when our services or the law change. The version on this page, with its last-updated date, is the current one. Material changes will be announced on this page before they take effect.`,
  },
  terms: {
    lastUpdated: "2026-12-19",
    body: `## About these terms
These terms apply when you book a table, join the waitlist, order food, buy or redeem a gift card, join Ember Rewards, or enquire about events and private hire at Ember & Oak, operated by [LEGAL ENTITY NAME]. By using this site you agree to these terms. If you do not agree, please do not use the site.

## Reservations, deposits and cancellations
A reservation is confirmed only when we send confirmation. Please tell us as early as you can if your party size or arrival time changes. Some bookings may require a deposit, which will be shown before you confirm and is applied to your bill. [OWNER TO CONFIRM: cancellation window, late-arrival grace period, and any no-show charge.] If we must cancel your booking, we will contact you as soon as possible and refund any deposit paid.

## Ordering, prices and payment
Menu items, availability and prices can change; the price shown when you confirm your order is the price you pay, including any taxes and fees shown at checkout. Payment is taken through our payment provider; we do not store your full card details. If an item becomes unavailable after you order, we will contact you to offer a substitute or a refund for that item. Please tell us about allergies before ordering — dishes are prepared in a kitchen that handles common allergens.

## Gift cards
Gift cards can be redeemed against food and drink at Ember & Oak, in whole or in part, until the balance is used. Gift cards cannot be exchanged for cash except where the law requires it. Treat your gift card code like cash: we cannot replace balances redeemed by someone who had the code. [OWNER TO CONFIRM: expiry period, if any, and refund rules for unused cards.]

## Loyalty points
Ember Rewards points are earned and redeemed as described on the loyalty page. Points have no cash value, cannot be transferred, and may expire as stated in the programme rules. We may change or end the programme with reasonable notice; points already earned will be honoured for [OWNER TO CONFIRM: period] after any such change.

## Events and private hire
Event and private-hire bookings are confirmed only under a written agreement covering date, numbers, menu, deposit and cancellation terms. An enquiry through this site is not a confirmed booking.

## Cookies and acceptable use
You agree not to misuse this site, attempt to access other guests' data, interfere with its security, or place false bookings or orders. We may suspend accounts used in breach of these terms.

## Liability and governing law
Nothing in these terms limits liability that cannot be limited by law. Subject to that, we are not liable for losses that were not reasonably foreseeable when you booked or ordered. These terms are governed by the law of [OWNER TO SUPPLY: jurisdiction], and disputes will be handled by its courts.

## Changes to these terms
We may update these terms from time to time. The version on this page, with its last-updated date, applies to bookings and orders made after that date.`,
  },
};

/**
 * Fill empty sections from the shipped defaults. Admin-saved content
 * (localStorage demo saves, or backend content loaded into the editor)
 * always wins section by section; only a section the admin has never
 * saved shows the approved default copy.
 */
export function withDefaultContentSlots(slots: ContentSlots): ContentSlots {
  return {
    press: {
      ...slots.press,
      intro: slots.press.intro.trim() ? slots.press.intro : DEFAULT_CONTENT_SLOTS.press.intro,
    },
    privacy: slots.privacy.body.trim() ? slots.privacy : { ...DEFAULT_CONTENT_SLOTS.privacy },
    terms: slots.terms.body.trim() ? slots.terms : { ...DEFAULT_CONTENT_SLOTS.terms },
  };
}

/* ---------------- storage read (sample mode, zod-free) ---------------- */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Trimmed string within [min, max] after trim, else null (schema reject). */
function trimmed(v: unknown, min: number, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : null;
}

// Local calendar today, matching the editor inputs' max={todayISO()}.
// The UTC date (toISOString) disagreed by a day near midnight: east of UTC
// it rejected today's press/legal date, west of UTC it allowed tomorrow's.
const isRealDate = isRealISODate;
const today = (): string => todayISO();

function parsePressItem(v: unknown): PressItem | null {
  if (!isRecord(v)) return null;
  if (typeof v.id !== "number" || Number.isNaN(v.id)) return null;
  const outlet = trimmed(v.outlet, 1, Number.POSITIVE_INFINITY);
  const headline = trimmed(v.headline, 8, Number.POSITIVE_INFINITY);
  const quote = trimmed(v.quote, 0, 400);
  const date = trimmed(v.date, 1, Number.POSITIVE_INFINITY);
  const url = trimmed(v.url, 0, Number.POSITIVE_INFINITY);
  if (outlet === null || headline === null || quote === null || date === null || url === null) return null;
  if (!isRealDate(date) || date > today()) return null;
  if (url !== "" && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(url)) return null;
  if (typeof v.published !== "boolean") return null;
  return { id: v.id, outlet, headline, quote, date, url, published: v.published };
}

function parseAwardItem(v: unknown): AwardItem | null {
  if (!isRecord(v)) return null;
  if (typeof v.id !== "number" || Number.isNaN(v.id)) return null;
  const name = trimmed(v.name, 2, Number.POSITIVE_INFINITY);
  const body = trimmed(v.body, 2, Number.POSITIVE_INFINITY);
  const year = trimmed(v.year, 0, Number.POSITIVE_INFINITY);
  if (name === null || body === null || year === null || !/^\d{4}$/.test(year)) return null;
  if (typeof v.published !== "boolean") return null;
  return { id: v.id, name, body, year, published: v.published };
}

function parsePress(v: Record<string, unknown>): PressContent | null {
  const merged = { ...EMPTY_CONTENT_SLOTS.press, ...v };
  const intro = trimmed(merged.intro, 0, 600);
  const mediaContactName = trimmed(merged.mediaContactName, 0, 80);
  const mediaContactEmail = trimmed(merged.mediaContactEmail, 0, Number.POSITIVE_INFINITY);
  const mediaContactPhone = trimmed(merged.mediaContactPhone, 0, Number.POSITIVE_INFINITY);
  const factOpened = trimmed(merged.factOpened, 0, 60);
  const factSeats = trimmed(merged.factSeats, 0, 60);
  if (intro === null || mediaContactName === null || mediaContactEmail === null ||
      mediaContactPhone === null || factOpened === null || factSeats === null) return null;
  if (mediaContactEmail !== "" && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(mediaContactEmail)) return null;
  if (mediaContactPhone !== "") {
    const digits = mediaContactPhone.replace(/\D/g, "").length;
    if (digits < 7 || digits > 15) return null;
  }
  if (!Array.isArray(merged.items) || !Array.isArray(merged.awards)) return null;
  const items: PressItem[] = [];
  for (const item of merged.items) {
    const parsed = parsePressItem(item);
    if (!parsed) return null;
    items.push(parsed);
  }
  const awards: AwardItem[] = [];
  for (const award of merged.awards) {
    const parsed = parseAwardItem(award);
    if (!parsed) return null;
    awards.push(parsed);
  }
  return {
    intro, mediaContactName, mediaContactEmail, mediaContactPhone,
    factOpened, factSeats, items, awards,
  };
}

function parseLegal(v: Record<string, unknown>): LegalContent | null {
  const merged = { ...EMPTY_CONTENT_SLOTS.privacy, ...v };
  if (typeof merged.body !== "string" || merged.body.length > 60_000) return null;
  const lastUpdated = trimmed(merged.lastUpdated, 0, Number.POSITIVE_INFINITY);
  if (lastUpdated === null) return null;
  if (lastUpdated !== "" && (!isRealDate(lastUpdated) || lastUpdated > today())) return null;
  // Body/date pairing (schema superRefine): both or neither.
  if (Boolean(merged.body.trim()) !== Boolean(lastUpdated)) return null;
  return { body: merged.body, lastUpdated };
}

/** Parse stored JSON; any corruption/invalid section falls back to empty
 *  for that section only, so one bad slot never blanks the others. */
export function parseContentSlots(raw: string | null): ContentSlots {
  if (!raw) return structuredClone(EMPTY_CONTENT_SLOTS);
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return structuredClone(EMPTY_CONTENT_SLOTS); }
  if (!isRecord(data)) return structuredClone(EMPTY_CONTENT_SLOTS);
  const section = (value: unknown): Record<string, unknown> =>
    isRecord(value) ? { ...value } : {};
  const press = parsePress(section(data.press));
  const privacy = parseLegal(section(data.privacy));
  const terms = parseLegal(section(data.terms));
  return {
    press: press ?? structuredClone(EMPTY_CONTENT_SLOTS.press),
    privacy: privacy ?? { ...EMPTY_CONTENT_SLOTS.privacy },
    terms: terms ?? { ...EMPTY_CONTENT_SLOTS.terms },
  };
}

export function readContentSlots(): ContentSlots {
  try { return parseContentSlots(localStorage.getItem(CONTENT_SLOTS_STORAGE_KEY)); }
  catch { return structuredClone(EMPTY_CONTENT_SLOTS); }
}

/* ---------------- merge / fallback resolvers ---------------- */

export interface ResolvedPress {
  /** null → render the honest placeholder intro. */
  intro: string | null;
  mediaContact: { name: string; email: string; phone: string } | null;
  factOpened: string | null;
  factSeats: string | null;
  /** Published only, newest first. Empty → placeholder coverage slots. */
  items: PressItem[];
  awards: AwardItem[];
  hasAdminContent: boolean;
}

export function resolvePressContent(press: PressContent): ResolvedPress {
  const items = press.items.filter((i) => i.published)
    .sort((a, b) => b.date.localeCompare(a.date));
  const awards = press.awards.filter((a) => a.published)
    .sort((a, b) => b.year.localeCompare(a.year));
  const mediaContact = press.mediaContactEmail.trim() || press.mediaContactName.trim() || press.mediaContactPhone.trim()
    ? { name: press.mediaContactName.trim(), email: press.mediaContactEmail.trim(), phone: press.mediaContactPhone.trim() }
    : null;
  const intro = press.intro.trim() || null;
  const factOpened = press.factOpened.trim() || null;
  const factSeats = press.factSeats.trim() || null;
  return {
    intro, mediaContact, factOpened, factSeats, items, awards,
    hasAdminContent: Boolean(intro || mediaContact || factOpened || factSeats || items.length || awards.length),
  };
}

export interface LegalSectionOut { heading: string | null; paragraphs: string[] }
export interface ResolvedLegal {
  /** true → render the honest placeholder skeleton, nothing invented. */
  isPlaceholder: boolean;
  sections: LegalSectionOut[];
  lastUpdated: string | null;
}

/** Split admin plain text: blank line = paragraph, "## " line = heading. */
export function parseLegalBody(body: string): LegalSectionOut[] {
  const sections: LegalSectionOut[] = [];
  let current: LegalSectionOut = { heading: null, paragraphs: [] };
  for (const block of body.split(/\n\s*\n/)) {
    const text = block.trim();
    if (!text) continue;
    if (text.startsWith("## ")) {
      const [first, ...rest] = text.split("\n");
      if (current.heading || current.paragraphs.length) sections.push(current);
      current = { heading: first.slice(3).trim(), paragraphs: [] };
      const restText = rest.join("\n").trim();
      if (restText) current.paragraphs.push(restText);
    } else {
      current.paragraphs.push(text);
    }
  }
  if (current.heading || current.paragraphs.length) sections.push(current);
  return sections;
}

export function resolveLegalContent(slot: LegalContent): ResolvedLegal {
  if (!slot.body.trim()) return { isPlaceholder: true, sections: [], lastUpdated: null };
  return {
    isPlaceholder: false,
    sections: parseLegalBody(slot.body),
    lastUpdated: slot.lastUpdated.trim() || null,
  };
}
