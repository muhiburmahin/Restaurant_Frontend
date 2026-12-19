import { RESTAURANT } from "@/lib/constants/restaurant";
import { formatAddress, formatPhone, isRealISODate } from "@/lib/format";
import type { ThemePresetId, ThemeTokenKey } from "@/lib/theme/presets";

/**
 * Pure mappers from backend public payloads (apps/api) to the view
 * shapes the existing public UI already renders. No fetching here, so
 * tests/push2-public.test.ts can pin every translation.
 *
 * Backend truth (read-only source):
 * - GET /public/careers        -> { items, meta } open roles
 * - GET /public/careers/:id    -> one role (id or slug)
 * - GET /public/content/:key   -> { pageKey, blocks } keys HOME, STORY,
 *   VISIT, LOYALTY, PRESS, PRIVACY, TERMS, FOOTER, ANNOUNCEMENT
 *   (there is NO FAQ content key; FAQ is its own endpoint)
 * - GET /public/press          -> { items, blocks, isPlaceholder, message }
 * - GET /public/faq?limit=100  -> { items, meta, categoryCounts }
 * - GET /public/story          -> { blocks, team, timeline, suppliers }
 * - GET /public/restaurant     -> profile/location/hours/walkInWait/…
 * - GET /public/theme          -> { active, presets }
 */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const rec = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
/**
 * Backend/admin strings that become hrefs must not smuggle another scheme
 * (javascript:, data:, mailto:?subject=…) into the public page. Local
 * content slots are zod-validated on save, but the backend press/profile
 * payloads were trusted raw — validate at this boundary instead.
 */
export function safeExternalUrl(value: unknown): string {
  const raw = str(value);
  if (!raw || /\s/.test(raw)) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!url.hostname.includes(".") || url.username || url.password) return "";
    return url.href;
  } catch { return ""; }
}
export function safeEmail(value: unknown): string {
  const raw = str(value);
  return /^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]{2,}$/.test(raw) ? raw : "";
}
const itemsOf = (data: unknown): unknown[] => {
  if (Array.isArray(data)) return data;
  const items = rec(data).items;
  return Array.isArray(items) ? items : [];
};

/* ------------------------------- careers ------------------------------- */

export interface CareerRole {
  id: string;
  title: string;
  type: string;
  pay: string;
  location: string;
  blurb: string;
}

type JobType = "FULL_TIME" | "PART_TIME" | "SEASONAL";
const JOB_TYPE_LABELS: Record<JobType, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  SEASONAL: "Seasonal",
};
type Department = "KITCHEN" | "FRONT_OF_HOUSE" | "BAR" | "MANAGEMENT";
const DEPARTMENT_LABELS: Record<Department, string> = {
  KITCHEN: "Kitchen",
  FRONT_OF_HOUSE: "Front of house",
  BAR: "Bar",
  MANAGEMENT: "Management",
};
function labelFor<K extends string, V>(
  labels: Record<K, V>, key: string,
): V | undefined {
  return new Map<string, V>(Object.entries(labels)).get(key);
}

export function mapCareerRole(data: unknown): CareerRole | null {
  const r = rec(data);
  const id = str(r.id);
  const title = str(r.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    type: labelFor(JOB_TYPE_LABELS, str(r.type)) ?? (str(r.type) || "Role"),
    // Pay transparency: never invent a range the owner did not publish.
    pay: str(r.payRangeLabel) || "Pay not listed",
    location:
      str(r.locationLabel) ||
      labelFor(DEPARTMENT_LABELS, str(r.department)) ||
      str(r.department) ||
      "Ember & Oak",
    blurb: str(r.description),
  };
}

export function mapCareerRoles(data: unknown): CareerRole[] {
  return itemsOf(data)
    .map(mapCareerRole)
    .filter((r): r is CareerRole => r !== null);
}

/* ---------------------------- content blocks --------------------------- */

export interface ContentBlock {
  blockKey: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  imageUrl: string;
  isPlaceholder: boolean;
  updatedAt: string;
}

/**
 * The backend seed ships a few blocks whose body literally says
 * "Sample … copy — replace before launch" with isPlaceholder:false.
 * Rendering that as real copy would be dishonest, so it counts as
 * placeholder here and the existing labelled UI fallback stays.
 */
export function isSampleCopy(body: string): boolean {
  return /replace before launch/i.test(body) || /^sample\b/i.test(body.trim());
}

export function mapContentBlocks(data: unknown): ContentBlock[] {
  const blocks = Array.isArray(data) ? data : rec(data).blocks;
  if (!Array.isArray(blocks)) return [];
  return blocks.map((raw) => {
    const b = rec(raw);
    const body = str(b.body);
    return {
      blockKey: str(b.blockKey),
      title: str(b.title),
      body,
      data: rec(b.data),
      imageUrl: str(b.imageUrl),
      isPlaceholder: b.isPlaceholder === true || isSampleCopy(body),
      updatedAt: str(b.updatedAt),
    };
  });
}

/** First real (non-placeholder, non-empty) block body, optionally by key. */
export function contentBody(
  blocks: ContentBlock[],
  blockKeys?: string[],
): string | null {
  const usable = blocks.filter((b) => !b.isPlaceholder && b.body);
  const match = blockKeys?.length
    ? usable.find((b) => blockKeys.includes(b.blockKey))
    : usable[0];
  return match?.body ?? null;
}

export interface BackendLegal {
  /** Plain text in the content-slots format ("## " headings), "" = placeholder. */
  body: string;
  /** YYYY-MM-DD, "" when unset (content-slots LegalContent shape). */
  lastUpdated: string;
}

/**
 * PRIVACY / TERMS blocks -> the legal page's plain-text shape.
 * Placeholder or sample-seed blocks yield an empty body, so the page
 * keeps its honest owner/legal-supplied skeleton.
 */
export function mapLegalContent(data: unknown): BackendLegal {
  // Dashboard -> Content saves the legal slots as content-blocks
  // (PRIVACY/legal, TERMS/legal) with the full LegalContent JSON in
  // `data` ({ body, lastUpdated }) and a body mirror truncated to
  // 20,000 chars. Prefer the `data` document so long legal text is
  // never silently truncated and the owner-set date is honoured;
  // fall back to block bodies for blocks saved any other way.
  const all = mapContentBlocks(data).filter((b) => !b.isPlaceholder);
  const slot = all.find(
    (b) => str(b.data.body) && !isSampleCopy(str(b.data.body)),
  );
  if (slot) {
    const lastUpdated = str(slot.data.lastUpdated);
    return {
      body: str(slot.data.body),
      lastUpdated: isRealISODate(lastUpdated)
        ? lastUpdated
        : slot.updatedAt.slice(0, 10),
    };
  }
  const blocks = all.filter((b) => b.body);
  if (!blocks.length) return { body: "", lastUpdated: "" };
  const parts = blocks.map((b) => {
    const genericTitle = /^(privacy policy|terms( of service)?|policy|terms)$/i.test(b.title);
    if (b.title && !genericTitle && !b.body.startsWith("## ")) {
      return `## ${b.title}\n${b.body}`;
    }
    return b.body;
  });
  const updated = blocks
    .map((b) => b.updatedAt.slice(0, 10))
    .filter(isRealISODate)
    .sort()
    .at(-1);
  return { body: parts.join("\n\n"), lastUpdated: updated ?? "" };
}

/* -------------------------------- press -------------------------------- */

export interface PressCoverage {
  id: string;
  outlet: string;
  headline: string;
  quote: string;
  date: string; // YYYY-MM-DD
  url: string;
}
export interface PressAward {
  id: string;
  name: string;
  body: string;
  year: string;
}
export interface BackendPress {
  intro: string | null;
  mediaContact: { name: string; email: string; phone: string } | null;
  factOpened: string | null;
  factSeats: string | null;
  items: PressCoverage[];
  awards: PressAward[];
  hasAdminContent: boolean;
}

/**
 * Backend press items have no headline/date fields: outletName, quote,
 * awardLabel, url, createdAt. Quote items are coverage (headline falls
 * back to the award label, then the outlet — never invented); award-only
 * items become awards. PRESS blocks may carry the intro and, in their
 * structured `data`, media-contact / fact-sheet values.
 */
export function mapPress(data: unknown): BackendPress {
  const root = rec(data);
  const items: PressCoverage[] = [];
  const awards: PressAward[] = [];
  for (const raw of itemsOf(data)) {
    const p = rec(raw);
    const id = str(p.id);
    const outlet = str(p.outletName);
    const quote = str(p.quote);
    const awardLabel = str(p.awardLabel);
    const created = str(p.createdAt);
    if (quote) {
      items.push({
        id: id || `${outlet}-${created}`,
        outlet,
        headline: awardLabel || outlet,
        quote,
        date: created.slice(0, 10),
        url: safeExternalUrl(p.url),
      });
    } else if (awardLabel) {
      awards.push({
        id: id || awardLabel,
        name: awardLabel,
        body: outlet,
        year: created.slice(0, 4),
      });
    }
  }
  const blocks = mapContentBlocks({ blocks: root.blocks });
  let intro = contentBody(blocks, ["intro", "press-intro", "hero"]);
  let mediaContact: BackendPress["mediaContact"] = null;
  let factOpened: string | null = null;
  let factSeats: string | null = null;
  for (const block of blocks) {
    const d = block.data;
    const name = str(d.mediaContactName) || str(d.contactName);
    const email = safeEmail(d.mediaContactEmail) || safeEmail(d.contactEmail);
    const phone = str(d.mediaContactPhone) || str(d.contactPhone);
    if (!mediaContact && (name || email || phone)) mediaContact = { name, email, phone };
    factOpened ??= str(d.factOpened) || str(d.opened) || null;
    factSeats ??= str(d.factSeats) || str(d.seats) || null;
    // Dashboard -> Content saves the whole PressContent document as
    // the PRESS/press-slots block `data` JSON. Read its intro,
    // coverage items and awards too — otherwise admin-saved press
    // content silently never reaches the public page.
    if (block.blockKey === "press-slots" && !block.isPlaceholder) {
      intro ??= str(d.intro) || null;
      if (Array.isArray(d.items)) {
        for (const raw of d.items) {
          const item = rec(raw);
          if (item.published === false) continue;
          const outlet = str(item.outlet);
          const headline = str(item.headline);
          if (!outlet || !headline) continue;
          if (items.some((i) => i.outlet === outlet && i.headline === headline)) continue;
          items.push({
            id: `slot-${str(item.id) || `${outlet}-${headline}`}`,
            outlet,
            headline,
            quote: str(item.quote),
            date: str(item.date).slice(0, 10),
            url: safeExternalUrl(item.url),
          });
        }
      }
      if (Array.isArray(d.awards)) {
        for (const raw of d.awards) {
          const award = rec(raw);
          if (award.published === false) continue;
          const name = str(award.name);
          if (!name) continue;
          if (awards.some((a) => a.name === name && a.body === str(award.body))) continue;
          awards.push({
            id: `slot-${str(award.id) || name}`,
            name,
            body: str(award.body),
            year: str(award.year).slice(0, 4),
          });
        }
      }
    }
  }
  items.sort((a, b) => b.date.localeCompare(a.date));
  return {
    intro,
    mediaContact,
    factOpened,
    factSeats,
    items,
    awards,
    hasAdminContent: Boolean(
      intro || mediaContact || factOpened || factSeats || items.length || awards.length,
    ),
  };
}

/* --------------------------------- faq --------------------------------- */

export interface FaqItem {
  q: string;
  a: string;
  category: string;
}

export function mapFaqs(data: unknown): FaqItem[] {
  return itemsOf(data)
    .map((raw) => {
      const f = rec(raw);
      return { q: str(f.question), a: str(f.answer), category: str(f.category) };
    })
    .filter((f) => f.q && f.a);
}

/* -------------------------------- story -------------------------------- */

export interface StoryData {
  intro: string | null;
  sourcing: string | null;
  team: { name: string; role: string; bio: string; photoUrl: string }[];
  timeline: { year: string; title: string; line: string }[];
  suppliers: { name: string; kind: string; distanceLabel: string }[];
}

export function mapStory(data: unknown): StoryData {
  const root = rec(data);
  const blocks = mapContentBlocks({ blocks: root.blocks });
  const list = (key: "team" | "timeline" | "suppliers"): Record<string, unknown>[] => {
    const value = root[key];
    return Array.isArray(value) ? value.map(rec) : [];
  };
  return {
    intro: contentBody(blocks, ["intro", "hero", "story"]),
    sourcing: contentBody(blocks, ["sourcing"]),
    team: list("team")
      .map((t) => ({
        name: str(t.name),
        role: str(t.roleTitle),
        bio: str(t.bio),
        photoUrl: str(t.photoUrl),
      }))
      .filter((t) => t.name || t.role),
    timeline: list("timeline")
      .map((t) => ({ year: str(t.yearLabel), title: str(t.title), line: str(t.body) }))
      .filter((t) => t.title),
    suppliers: list("suppliers")
      .map((s) => ({
        name: str(s.name),
        kind: str(s.kind),
        distanceLabel: str(s.distanceLabel),
      }))
      .filter((s) => s.name),
  };
}

/* ----------------------------- restaurant ------------------------------ */

export type RestaurantProfile = typeof RESTAURANT;

const DAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

/** "17:00" -> "5:00 PM"; anything else passes through unchanged. */
export function formatClock(value: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return value;
  const hour = Number(m[1]);
  const suffix = hour >= 12 ? "PM" : "AM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${m[2]} ${suffix}`;
}

function hoursLabel(open: string, close: string): string {
  return open && close ? `${formatClock(open)} – ${formatClock(close)}` : "Closed";
}

/**
 * GET /public/restaurant merged over the design constants. Fields the
 * backend does not serve (rating, review count, kitchen-close label,
 * loyalty figures) keep the constants and stay sample-labelled in UI.
 */
export function mapRestaurantProfile(
  data: unknown,
  fallback: RestaurantProfile = RESTAURANT,
): RestaurantProfile {
  const root = rec(data);
  const profile = rec(root.profile);
  const location = rec(root.location);
  const walkInWait = rec(root.walkInWait);
  const policies = rec(root.policies);
  const reservation = rec(policies.reservation);
  const cancellation = rec(policies.cancellation);

  const backendPhone = str(profile.phone) || str(location.phone);
  const phone = backendPhone ? formatPhone(backendPhone) : fallback.phone;
  const phoneDigits = backendPhone.replace(/[^\d+]/g, "");
  const address =
    formatAddress([
      str(location.addressLine1),
      str(location.addressLine2),
      str(location.city),
      [str(location.state), str(location.postalCode)].filter(Boolean).join(" "),
    ]) || fallback.address;

  // Backend hours: one row per weekday, dayOfWeek 0=Sunday. The UI
  // constants are Monday-first; keep that order and shape.
  let hours = fallback.hours;
  if (Array.isArray(root.hours) && root.hours.length) {
    const byDay = new Map<number, Record<string, unknown>>();
    for (const raw of root.hours) {
      const h = rec(raw);
      const day = num(h.dayOfWeek);
      if (day !== null && day >= 0 && day <= 6) byDay.set(day, h);
    }
    if (byDay.size) {
      hours = [1, 2, 3, 4, 5, 6, 0].map((day) => {
        const h = byDay.get(day);
        const closed = !h || h.isClosed === true;
        return {
          day: DAY_NAMES[day],
          venue: closed ? "Closed" : hoursLabel(str(h.venueOpen), str(h.venueClose)),
          kitchen: closed ? "Closed" : hoursLabel(str(h.kitchenOpen), str(h.kitchenClose)),
          ...(day === 0 ? { quiet: true } : {}),
        };
      });
    }
  }

  const areas = Array.isArray(root.diningAreas)
    ? root.diningAreas.map((a) => str(rec(a).name)).filter(Boolean)
    : [];
  const depositCents = num(reservation.depositPerGuestCents);

  return {
    ...fallback,
    name: str(profile.name) || fallback.name,
    tagline: str(profile.tagline) || fallback.tagline,
    phone,
    phoneHref: phoneDigits ? `tel:${phoneDigits}` : fallback.phoneHref,
    email: safeEmail(profile.email) || safeEmail(location.email) || fallback.email,
    address,
    walkInWaitMinutes:
      num(walkInWait.minutes) ?? num(location.walkInWaitMinutes) ?? fallback.walkInWaitMinutes,
    hours,
    areas: areas.length ? areas : fallback.areas,
    bookingWindowDays: num(reservation.bookingWindowDays) ?? fallback.bookingWindowDays,
    maxOnlinePartySize: num(reservation.maxOnlinePartySize) ?? fallback.maxOnlinePartySize,
    depositPerGuest: depositCents !== null ? depositCents / 100 : fallback.depositPerGuest,
    depositThreshold: num(reservation.depositPartyThreshold) ?? fallback.depositThreshold,
    cancellationWindowHours:
      num(cancellation.freeCancelHours) ?? fallback.cancellationWindowHours,
  };
}

/* -------------------------------- theme -------------------------------- */

export type BackendPresetKey =
  | "charcoal-gold" | "deep-green-gold" | "forest-brass"
  | "navy-copper" | "burgundy-cream" | "slate-amber";
/** Frontend presets the backend keys map to (terracotta has no backend key). */
export type FrontendPresetId = Exclude<ThemePresetId, "terracotta">;

export interface SiteTheme {
  /** Frontend preset id the backend preset maps to, or null for custom. */
  presetId: FrontendPresetId | null;
  /** Token overrides for custom colours (light mode), {} for presets. */
  lightOverrides: Partial<Record<ThemeTokenKey, string>>;
  headingFont: string;
  bodyFont: string;
  version: number | null;
}

/** Backend preset keys -> this frontend's designed preset ids. */
export const BACKEND_PRESET_TO_FRONTEND: Record<BackendPresetKey, FrontendPresetId> = {
  "charcoal-gold": "ember-oak",
  "deep-green-gold": "forest",
  "forest-brass": "forest",
  "navy-copper": "midnight",
  "burgundy-cream": "burgundy",
  "slate-amber": "mono",
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v: unknown): string => (typeof v === "string" && HEX.test(v) ? v : "");

/**
 * GET /public/theme -> site theme. Backend colour semantics differ from
 * the frontend tokens: backend primary = dark brand surface (frontend
 * --color-secondary), secondary = metallic accent (frontend
 * --color-primary), accent = highlight, background/surface/text/
 * mutedText map directly. Known presets use the frontend's designed
 * AA token sets instead of raw colour mapping.
 */
export function mapSiteTheme(data: unknown): SiteTheme | null {
  const active = rec(rec(data).active);
  if (!Object.keys(active).length) return null;
  const presetKey = str(active.presetKey);
  const presetId = labelFor(BACKEND_PRESET_TO_FRONTEND, presetKey) ?? null;

  const primary = hex(active.primary);
  const secondary = hex(active.secondary);
  const accent = hex(active.accent);
  const background = hex(active.background);
  const surface = hex(active.surface);
  const text = hex(active.text);
  const mutedText = hex(active.mutedText);

  const lightOverrides: Partial<Record<ThemeTokenKey, string>> = {};
  if (!presetId) {
    if (secondary) {
      lightOverrides["--color-primary"] = secondary;
      lightOverrides["--color-primary-on-dark"] = secondary;
    }
    if (primary) {
      lightOverrides["--color-secondary"] = primary;
      lightOverrides["--color-on-primary"] = primary;
    }
    if (accent) lightOverrides["--color-gold-text"] = accent;
    if (background) {
      lightOverrides["--color-background"] = background;
      lightOverrides["--color-on-dark"] = background;
    }
    if (surface) lightOverrides["--color-surface"] = surface;
    if (text) lightOverrides["--color-ink"] = text;
    if (mutedText) lightOverrides["--color-ink-muted"] = mutedText;
  }

  return {
    presetId,
    lightOverrides,
    headingFont: str(active.headingFont),
    bodyFont: str(active.bodyFont),
    version: num(active.version),
  };
}
