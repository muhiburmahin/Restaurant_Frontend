"use client";
import { CalendarPlus, ImageIcon, Mail, MapPin, Plus, Trash2, Users } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Cell, FilterTabs, LoadBanner, Panel, StatCard, StatusBadge, Toggle, downloadCsv, focusFirstInvalid, tdCls, thCls } from "@/features/admin/shared";
import {
  createFaq, createTimelineItem, deleteFaq, deleteTimelineItem, fetchContentBlocks, fetchFaqs,
  fetchGallery, fetchNewsletter, fetchTeam, fetchTimeline, findBlock, updateGalleryItem,
  upsertContentBlock, type ContentBlock, type FaqRow, type GalleryRow, type NewsletterList,
  type TeamRow, type TimelineRow,
} from "@/features/admin/api";
import { apiErrorMessage } from "@/lib/api/client";
import { formatDate, formatPhone, todayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { CAREERS } from "@/lib/sample/careers";
import { FAQS } from "@/lib/sample/faqs";
import { GALLERY } from "@/lib/sample/gallery";
import { emailSchema, phoneSchema } from "@/lib/validation/schemas";
import {
  EMPTY_CONTENT_SLOTS, parseContentSlots, readContentSlots, validateContentSlots,
  withDefaultContentSlots, writeContentSlots, type ContentSlots,
} from "@/features/content/content-slots";
import { LegalSlotsEditor, PressSlotsEditor } from "@/features/content/content-slots-editor";

type Tab = "profile" | "blocks" | "locations" | "gallery" | "faq" | "press" | "legal" | "team" | "newsletter" | "careers";

interface SpecialDate { id: number; date: string; label: string; hours: string }
type TimelineEntry = TimelineRow;

const GALLERY_CATEGORIES = ["Room", "Kitchen", "Bar", "Private", "Food"] as const;
type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];
type GalleryFilter = "All" | GalleryCategory;
const APPLICATION_STATUSES = [
  "New", "Reviewed", "Interview", "Hired", "Rejected",
] as const;
type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
const isApplicationStatus = (v: string): v is ApplicationStatus =>
  APPLICATION_STATUSES.some((status) => status === v);

interface Application {
  id: string; name: string; role: string; applied: string;
  experience: string; status: ApplicationStatus;
}
type SignupConsent =
  | "Confirmed (double opt-in)" | "Pending confirmation" | "Unsubscribed";
interface Signup {
  email: string; source: string; date: string; consent: SignupConsent;
}
interface ProfileForm {
  name: string; tagline: string; phone: string; email: string; address: string;
}
interface BlocksForm {
  heroHeadline: string; heroSub: string; story: string; announcement: string;
}
interface NewsletterCounts { confirmed: number; pending: number; unsubscribed: number }
interface ContentTotals {
  blocks: number; gallery: number; faqs: number; timeline: number;
  newsletter: number; team: number;
}
interface SpecialDateForm { date: string; label: string; hours: string }
interface FaqForm { q: string; a: string }
interface TimelineForm { year: string; title: string; note: string }
interface ServicePeriod { name: string; days: string; time: string; on: boolean }
const INITIAL_SIGNUPS: Signup[] = [
  { email: "maya@example.com", source: "Homepage footer", date: "2026-12-16", consent: "Confirmed (double opt-in)" },
  { email: "daniel@example.com", source: "Reservation confirmation", date: "2026-12-15", consent: "Confirmed (double opt-in)" },
  { email: "priya@example.com", source: "Events page", date: "2026-12-14", consent: "Confirmed (double opt-in)" },
  { email: "tom@example.com", source: "Gift card checkout", date: "2026-12-12", consent: "Confirmed (double opt-in)" },
  { email: "ruth@example.com", source: "Homepage footer", date: "2026-12-11", consent: "Pending confirmation" },
];

const INITIAL_APPLICATIONS: Application[] = [
  { id: "APP-1042", name: "Jordan Lee (sample)", role: "Line Cook — Hearth", applied: "2026-12-16", experience: "3 years, hot line", status: "New" },
  { id: "APP-1041", name: "Casey Wu (sample)", role: "Server", applied: "2026-12-15", experience: "2 years, wine service", status: "Reviewed" },
  { id: "APP-1039", name: "Robin Fox (sample)", role: "Host", applied: "2026-12-13", experience: "1 year, reservations desk", status: "Interview" },
  { id: "APP-1036", name: "Sam Whitaker (sample)", role: "Server", applied: "2026-12-10", experience: "4 years, fine dining", status: "Rejected" },
];

const TEAM_ROLES = [
  { role: "Executive Chef", count: 1, note: "Menu, hearth programme, kitchen team" },
  { role: "Head Sommelier", count: 1, note: "Wine list, pairings, cellar" },
  { role: "General Manager", count: 1, note: "Floor, bookings, private dining" },
  { role: "Line Cooks — Hearth", count: 4, note: "Dinner service, prep" },
  { role: "Servers & Hosts", count: 8, note: "Dining room, bar, front door" },
];

export default function ContentPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("profile");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(true);
  const [blockRecords, setBlockRecords] = useState<ContentBlock[]>([]);
  const [signups, setSignups] = useState<Signup[]>(INITIAL_SIGNUPS);
  const [newsletterCounts, setNewsletterCounts] = useState<NewsletterCounts>({
    confirmed: 1284, pending: 1, unsubscribed: 0,
  });
  const [teamMembers, setTeamMembers] = useState<TeamRow[]>([]);
  // Backend totals for the capped (limit=100) content lists.
  const [totals, setTotals] = useState<ContentTotals>({
    blocks: 0, gallery: 0, faqs: 0, timeline: 0, newsletter: 0, team: 0,
  });

  // --- Site settings & restaurant profile ---
  const [profile, setProfile] = useState<ProfileForm>({
    name: RESTAURANT.name, tagline: RESTAURANT.tagline, phone: RESTAURANT.phone,
    email: RESTAURANT.email, address: RESTAURANT.address,
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);

  function saveProfile(e: FormEvent): void {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (profile.name.trim().length < 2) errs["profile-name"] = "Enter the restaurant name (at least 2 characters) — it appears in the header, footer and confirmations.";
    if (!profile.tagline.trim()) errs["profile-tagline"] = "Enter a tagline — one short line shown under the name on the homepage.";
    const phone = phoneSchema.safeParse(profile.phone);
    if (!phone.success) errs["profile-phone"] = phone.error.issues[0]?.message ?? "Enter a valid phone number.";
    const email = emailSchema.safeParse(profile.email);
    if (!email.success) errs["profile-email"] = email.error.issues[0]?.message ?? "Enter a valid email address.";
    if (profile.address.trim().length < 8) errs["profile-address"] = "Enter the full street address (at least 8 characters) — guests use it for directions and parking.";
    setProfileErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["profile-name", "profile-tagline", "profile-phone", "profile-email", "profile-address"]); return; }
    setProfileSaved(true);
    toast("Restaurant profile saved (demo — changes apply to this preview only).");
  }

  // --- Content blocks ---
  const [blocks, setBlocks] = useState<BlocksForm>({
    heroHeadline: "Cooked over oak. Served without hurry.",
    heroSub: "Wood-fired cooking, poured with patience — in the heart of Downtown.",
    story: "Ember & Oak began with a single hearth and a simple idea: fire, good produce, and time. Everything on the menu passes over oak embers or through the hands of a small, stubborn team.",
    announcement: "Neighbourhood Night returns in January — free entry at the Hearth Bar.",
  });
  const [announcementOn, setAnnouncementOn] = useState(true);
  const [blockErrors, setBlockErrors] = useState<Record<string, string>>({});

  async function saveBlocks(e: FormEvent): Promise<void> {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (blocks.heroHeadline.trim().length < 8) errs["block-hero"] = "Hero headline is too short — write at least 8 characters so the homepage leads with a real line.";
    if (blocks.story.trim().length < 40) errs["block-story"] = `Story is ${blocks.story.trim().length} characters — write at least 40 so the About page does not look empty.`;
    if (announcementOn && !blocks.announcement.trim()) errs["block-announcement"] = "Announcement bar is on but empty — write the announcement or switch the bar off.";
    setBlockErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["block-hero", "block-story", "block-announcement"]); return; }
    const fb = (pageKey: string, blockKey: string): ContentBlock => ({
      id: `sample-${pageKey}-${blockKey}`, pageKey, blockKey, title: null, body: null,
      data: null, imageUrl: null, isPlaceholder: false, isPublished: true, sortOrder: 0,
    });
    try {
      const saved = await Promise.all([
        upsertContentBlock(findBlock(blockRecords, "HOME", "hero"),
          { pageKey: "HOME", blockKey: "hero", title: blocks.heroHeadline.trim(), body: blocks.heroSub.trim() || null, isPublished: true },
          fb("HOME", "hero")),
        upsertContentBlock(findBlock(blockRecords, "STORY", "story"),
          { pageKey: "STORY", blockKey: "story", body: blocks.story.trim(), isPublished: true },
          fb("STORY", "story")),
        upsertContentBlock(findBlock(blockRecords, "ANNOUNCEMENT", "announcement"),
          { pageKey: "ANNOUNCEMENT", blockKey: "announcement", body: blocks.announcement.trim() || null, isPublished: announcementOn },
          fb("ANNOUNCEMENT", "announcement")),
      ]);
      if (!saved[0].isSample)
        setBlockRecords((rs) => [...rs.filter((r) => !saved.some((x) => x.data.id === r.id)), ...saved.map((x) => x.data)]);
      toast(isSample ? "Content blocks saved (demo preview updated)." : "Content blocks saved.");
    } catch (err) { toast(apiErrorMessage(err), "error"); }
  }

  // --- Locations & hours ---
  const [hours, setHours] = useState(RESTAURANT.hours.map((h) => ({ ...h })));
  const [specialDates, setSpecialDates] = useState<SpecialDate[]>([
    { id: 1, date: "2026-12-25", label: "Christmas Day", hours: "Closed" },
    { id: 2, date: "2026-12-31", label: "New Year's Eve", hours: "5:00 PM – 1:00 AM" },
  ]);
  const [specialForm, setSpecialForm] = useState<SpecialDateForm>({
    date: "", label: "", hours: "",
  });
  const [specialErrors, setSpecialErrors] = useState<Record<string, string>>({});
  const [periods, setPeriods] = useState<ServicePeriod[]>([
    { name: "Lunch", days: "Saturday – Sunday", time: "11:00 AM – 2:30 PM", on: true },
    { name: "Dinner", days: "Tuesday – Sunday", time: "5:00 PM – 10:30 PM (kitchen)", on: true },
    { name: "Late bar", days: "Friday – Saturday", time: "10:30 PM – 12:00 AM", on: false },
  ]);

  function addSpecialDate(e: FormEvent): void {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!specialForm.date) errs["special-date"] = "Pick the special date.";
    else if (specialForm.date < todayISO()) errs["special-date"] = "That date has passed — special hours only apply to upcoming dates.";
    else if (specialDates.some((s) => s.date === specialForm.date)) errs["special-date"] = `A special-hours entry already exists for ${formatDate(specialForm.date)} — remove it first or pick another date.`;
    if (!specialForm.label.trim()) errs["special-label"] = "Give the date a label guests will recognise, e.g. “Christmas Day”.";
    if (!specialForm.hours.trim()) errs["special-hours"] = "Enter the hours for that date, or “Closed”.";
    setSpecialErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["special-date", "special-label", "special-hours"]); return; }
    setSpecialDates((s) => [...s, { id: Date.now(), ...specialForm }].sort((a, b) => a.date.localeCompare(b.date)));
    setSpecialForm({ date: "", label: "", hours: "" });
    toast(`Special hours added for ${formatDate(specialForm.date)} (demo).`);
  }

  // --- Gallery ---
  const [gallery, setGallery] = useState<GalleryRow[]>(GALLERY.map((g) => ({ ...g })));
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>("All");

  // --- FAQ ---
  const [faqs, setFaqs] = useState<FaqRow[]>(FAQS.map((f, i) => ({ id: String(i + 1), category: "General", isPublished: true, ...f })));
  const [faqForm, setFaqForm] = useState<FaqForm>({ q: "", a: "" });
  const [faqErrors, setFaqErrors] = useState<Record<string, string>>({});

  async function addFaq(e: FormEvent): Promise<void> {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (faqForm.q.trim().length < 8) errs["faq-q"] = "Write the question in full (at least 8 characters), the way a guest would ask it.";
    if (faqForm.a.trim().length < 20) errs["faq-a"] = `Answer is ${faqForm.a.trim().length} characters — write at least 20 so guests get a useful answer.`;
    setFaqErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["faq-q", "faq-a"]); return; }
    try {
      const r = await createFaq(faqForm.q.trim(), faqForm.a.trim(),
        { id: String(Date.now()), category: "General", q: faqForm.q.trim(), a: faqForm.a.trim(), isPublished: true });
      setFaqs((f) => [...f, r.data]);
      setFaqForm({ q: "", a: "" });
      toast(isSample ? "FAQ added to the list (demo)." : "FAQ added to the list.");
    } catch (err) { toast(apiErrorMessage(err), "error"); }
  }

  // --- Press / Privacy / Terms content slots (honest: nothing invented) ---
  // Sample-mode persistence via localStorage (cart pattern); empty slots keep
  // the public placeholder. Backend GET/PUT /content-slots still needed.
  const [slots, setSlots] = useState<ContentSlots>(EMPTY_CONTENT_SLOTS);
  const [slotsLoaded, setSlotsLoaded] = useState(false);
  async function saveSlots(next: ContentSlots): Promise<Record<string, string>> {
    if (isSample) {
      const errs = writeContentSlots(next);
      if (!Object.keys(errs).length) setSlots(next);
      return errs;
    }
    const errs = validateContentSlots(next);
    if (Object.keys(errs).length) return errs;
    const fb = (pageKey: string, blockKey: string): ContentBlock => ({
      id: `sample-${pageKey}-${blockKey}`, pageKey, blockKey, title: null, body: null,
      data: null, imageUrl: null, isPlaceholder: false, isPublished: true, sortOrder: 0,
    });
    try {
      const saved = await Promise.all([
        upsertContentBlock(findBlock(blockRecords, "PRESS", "press-slots"),
          { pageKey: "PRESS", blockKey: "press-slots", data: next.press, isPublished: true }, fb("PRESS", "press-slots")),
        upsertContentBlock(findBlock(blockRecords, "PRIVACY", "legal"),
          { pageKey: "PRIVACY", blockKey: "legal", data: next.privacy, body: next.privacy.body.slice(0, 20000) || null, isPublished: Boolean(next.privacy.body.trim()) }, fb("PRIVACY", "legal")),
        upsertContentBlock(findBlock(blockRecords, "TERMS", "legal"),
          { pageKey: "TERMS", blockKey: "legal", data: next.terms, body: next.terms.body.slice(0, 20000) || null, isPublished: Boolean(next.terms.body.trim()) }, fb("TERMS", "legal")),
      ]);
      setBlockRecords((rs) => [...rs.filter((r) => !saved.some((x) => x.data.id === r.id)), ...saved.map((x) => x.data)]);
      setSlots(next);
      return {};
    } catch (err) { return { form: apiErrorMessage(err) }; }
  }

  // --- Team & timeline ---
  const [timeline, setTimeline] = useState<TimelineEntry[]>([
    { id: "1", year: "2023", title: "The hearth is lit (sample)", note: "Sample milestone — replace with the restaurant's real history before publishing." },
    { id: "2", year: "2025", title: "Private dining opens (sample)", note: "Sample milestone — replace with the restaurant's real history before publishing." },
  ]);
  const [timelineForm, setTimelineForm] = useState<TimelineForm>({
    year: "", title: "", note: "",
  });
  const [timelineErrors, setTimelineErrors] = useState<Record<string, string>>({});

  async function addTimeline(e: FormEvent): Promise<void> {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!/^\d{4}$/.test(timelineForm.year.trim())) errs["timeline-year"] = "Enter a 4-digit year, e.g. 2024.";
    if (timelineForm.title.trim().length < 4) errs["timeline-title"] = "Give the milestone a short title (at least 4 characters).";
    if (timelineForm.note.trim().length < 12) errs["timeline-note"] = "Add a one-line note (at least 12 characters) so the timeline reads like a story.";
    setTimelineErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["timeline-year", "timeline-title", "timeline-note"]); return; }
    const row = { year: timelineForm.year.trim(), title: timelineForm.title.trim(), note: timelineForm.note.trim() };
    try {
      const r = await createTimelineItem(row, { id: String(Date.now()), ...row });
      setTimeline((t) => [...t, r.data].sort((a, b) => a.year.localeCompare(b.year)));
      setTimelineForm({ year: "", title: "", note: "" });
      toast(isSample ? "Timeline entry added (demo)." : "Timeline entry added.");
    } catch (err) { toast(apiErrorMessage(err), "error"); }
  }

  // --- Newsletter & careers ---
  const [applications, setApplications] = useState<Application[]>(INITIAL_APPLICATIONS);
  const newApplications = applications.filter((a) => a.status === "New").length;

  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const sampleNewsletter: NewsletterList = {
        items: INITIAL_SIGNUPS.map((x, i) => ({
          id: String(i), email: x.email, source: x.source,
          status: x.consent.startsWith("Confirmed") ? "confirmed" : "pending",
          createdAt: `${x.date}T00:00:00.000Z`,
        })),
        counts: { confirmed: 1284, pending: 1, unsubscribed: 0 },
        total: INITIAL_SIGNUPS.length,
      };
      const [blocksRes, galleryRes, faqRes, timelineRes, newsletterRes, teamRes] = await Promise.all([
        fetchContentBlocks(), fetchGallery(GALLERY.map((g) => ({ ...g }))),
        fetchFaqs(FAQS.map((f, i) => ({ id: String(i + 1), category: "General", isPublished: true, ...f }))),
        fetchTimeline([
          { id: "1", year: "2023", title: "The hearth is lit (sample)", note: "Sample milestone — replace with the restaurant's real history before publishing." },
          { id: "2", year: "2025", title: "Private dining opens (sample)", note: "Sample milestone — replace with the restaurant's real history before publishing." },
        ]),
        fetchNewsletter(sampleNewsletter), fetchTeam(),
      ]);
      const sample = blocksRes.isSample;
      setIsSample(sample);
      setGallery(galleryRes.data); setFaqs(faqRes.data); setTimeline(timelineRes.data);
      setNewsletterCounts(newsletterRes.data.counts);
      setSignups(newsletterRes.data.items.map((x) => ({
        email: x.email, source: x.source ?? "—", date: x.createdAt.slice(0, 10),
        consent: x.status === "confirmed" ? "Confirmed (double opt-in)"
          : x.status === "pending" ? "Pending confirmation" : "Unsubscribed",
      })));
      setTeamMembers(teamRes.data.items);
      setTotals({
        blocks: blocksRes.data.meta?.total ?? blocksRes.data.items.length,
        gallery: galleryRes.total, faqs: faqRes.total,
        timeline: timelineRes.total, newsletter: newsletterRes.data.total,
        team: teamRes.data.meta?.total ?? teamRes.data.items.length,
      });
      if (sample) {
        // Editor opens on the shipped approved defaults until admin saves.
        setSlots(withDefaultContentSlots(readContentSlots()));
      } else {
        const records = blocksRes.data.items;
        setBlockRecords(records);
        const hero = findBlock(records, "HOME", "hero");
        const story = findBlock(records, "STORY", "story");
        const announcement = findBlock(records, "ANNOUNCEMENT", "announcement");
        setBlocks({
          heroHeadline: hero?.title ?? "", heroSub: hero?.body ?? "",
          story: story?.body ?? "", announcement: announcement?.body ?? "",
        });
        setAnnouncementOn(announcement?.isPublished ?? false);
        const pressData = findBlock(records, "PRESS", "press-slots")?.data;
        const privacyData = findBlock(records, "PRIVACY", "legal")?.data;
        const termsData = findBlock(records, "TERMS", "legal")?.data;
        setSlots(withDefaultContentSlots(parseContentSlots(JSON.stringify({
          press: pressData ?? EMPTY_CONTENT_SLOTS.press,
          privacy: privacyData ?? EMPTY_CONTENT_SLOTS.privacy,
          terms: termsData ?? EMPTY_CONTENT_SLOTS.terms,
        }))));
      }
      setSlotsLoaded(true);
    } catch (e) { setLoadError(apiErrorMessage(e)); }
    finally { setLoading(false); }
  }, []);
  // Initial data load from the backend (external system sync).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const pagerEnabled = !isSample && !loading;
  const blocksPager = useLoadMore({
    items: blockRecords, total: totals.blocks, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchContentBlocks([], page);
      return { items: r.data.items, total: r.data.meta?.total ?? r.data.items.length };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setBlockRecords(items); setTotals((t) => ({ ...t, blocks: total })); },
  });
  const galleryPager = useLoadMore({
    items: gallery, total: totals.gallery, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchGallery([], page);
      return { items: r.data, total: r.total };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setGallery(items); setTotals((t) => ({ ...t, gallery: total })); },
  });
  const faqsPager = useLoadMore({
    items: faqs, total: totals.faqs, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchFaqs([], page);
      return { items: r.data, total: r.total };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setFaqs(items); setTotals((t) => ({ ...t, faqs: total })); },
  });
  const teamPager = useLoadMore({
    items: teamMembers, total: totals.team, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchTeam([], page);
      return { items: r.data.items, total: r.data.meta?.total ?? r.data.items.length };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setTeamMembers(items); setTotals((t) => ({ ...t, team: total })); },
  });
  const timelinePager = useLoadMore({
    items: timeline, total: totals.timeline, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchTimeline([], page);
      return { items: r.data, total: r.total };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setTimeline(items); setTotals((t) => ({ ...t, timeline: total })); },
  });
  const newsletterPager = useLoadMore({
    items: signups, total: totals.newsletter, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchNewsletter(
        { items: [], counts: newsletterCounts, total: totals.newsletter }, page);
      setNewsletterCounts(r.data.counts);
      return {
        items: r.data.items.map((x) => ({
          email: x.email, source: x.source ?? "—", date: x.createdAt.slice(0, 10),
          consent: x.status === "confirmed" ? "Confirmed (double opt-in)"
            : x.status === "pending" ? "Pending confirmation" : "Unsubscribed",
        })),
        total: r.data.total,
      };
    },
    getId: (x) => x.email,
    onAppend: (items, total) => { setSignups(items); setTotals((t) => ({ ...t, newsletter: total })); },
  });

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "profile", label: "Site settings & profile", count: 1 },
    { id: "blocks", label: "Content blocks", count: 4 },
    { id: "locations", label: "Locations & hours", count: specialDates.length },
    { id: "gallery", label: "Gallery", count: gallery.length },
    { id: "faq", label: "FAQ", count: faqs.length },
    { id: "press", label: "Press", count: slots.press.items.length },
    { id: "legal", label: "Legal pages", count: (slots.privacy.body.trim() ? 1 : 0) + (slots.terms.body.trim() ? 1 : 0) },
    { id: "team", label: "Team & timeline", count: timeline.length },
    { id: "newsletter", label: "Newsletter", count: signups.length },
    { id: "careers", label: "Careers inbox", count: newApplications },
  ];

  const visibleGallery = useMemo(
    () => (galleryFilter === "All" ? gallery : gallery.filter((g) => g.category === galleryFilter)),
    [gallery, galleryFilter],
  );

  return (
    <div className="min-w-0 space-y-6">
      <AdminHead eyebrow="Content & site" title="Content manager"
        line="Everything guests read on the public site — profile, blocks, hours, gallery, FAQ, press, legal pages, team, newsletter and careers — edited in one place." />

      <LoadBanner loading={loading} error={loadError} isSample={isSample} onRetry={() => void load()} />
      <FilterTabs tabs={tabs} value={tab} onChange={setTab} label="Content sections" />

      {tab === "profile" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Site settings & restaurant profile">
            <form onSubmit={saveProfile} noValidate className="space-y-4">
              <Field id="profile-name" label="Restaurant name" required error={profileErrors["profile-name"]}>
                <TextInput id="profile-name" autoComplete="organization" value={profile.name} error={profileErrors["profile-name"]}
                  onChange={(e) => { setProfile({ ...profile, name: e.target.value }); setProfileSaved(false); }} />
              </Field>
              <Field id="profile-tagline" label="Tagline" required error={profileErrors["profile-tagline"]}>
                <TextInput id="profile-tagline" value={profile.tagline} error={profileErrors["profile-tagline"]}
                  onChange={(e) => { setProfile({ ...profile, tagline: e.target.value }); setProfileSaved(false); }} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-[2fr_3fr]">
                <Field id="profile-phone" label="Phone" required error={profileErrors["profile-phone"]}>
                  <TextInput id="profile-phone" type="tel" autoComplete="off" value={profile.phone} error={profileErrors["profile-phone"]}
                    onChange={(e) => { setProfile({ ...profile, phone: e.target.value }); setProfileSaved(false); }} />
                </Field>
                <Field id="profile-email" label="Email" required error={profileErrors["profile-email"]}>
                  <TextInput id="profile-email" type="email" autoComplete="off" value={profile.email} error={profileErrors["profile-email"]}
                    onChange={(e) => { setProfile({ ...profile, email: e.target.value }); setProfileSaved(false); }} />
                </Field>
              </div>
              <Field id="profile-address" label="Address" required error={profileErrors["profile-address"]}
                hint="Shown in the footer, on the Visit page and in confirmation emails.">
                <TextInput id="profile-address" autoComplete="off" value={profile.address} error={profileErrors["profile-address"]}
                  onChange={(e) => { setProfile({ ...profile, address: e.target.value }); setProfileSaved(false); }} />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit">Save profile</Button>
                {profileSaved && <Badge tone="success">Saved — preview is live</Badge>}
              </div>
            </form>
          </Panel>

          <Panel title="Guest preview">
            <div className="overflow-hidden rounded-lg border border-line">
              <div className="on-dark bg-secondary px-6 py-8 text-center">
                <p className="eyebrow">Guest view · header &amp; footer</p>
                <p className="mt-2 font-display text-3xl font-semibold text-on-dark">{profile.name || "Restaurant name"}</p>
                <p className="mt-1 text-on-dark/80">{profile.tagline || "Your tagline"}</p>
              </div>
              <div className="space-y-2 bg-surface/60 px-6 py-5 text-[15px]">
                <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-gold-text" aria-hidden />{profile.address || "Address"}</p>
                <p className="flex items-center gap-2"><Mail className="size-4 shrink-0 text-gold-text" aria-hidden />{profile.email || "Email"} · {profile.phone ? formatPhone(profile.phone) : "Phone"}</p>
                <p className="text-sm text-ink-muted">This is exactly what guests see in the footer and on confirmations. Check the phone and email twice — booking replies go there.</p>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {tab === "blocks" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Content blocks">
            <form onSubmit={saveBlocks} noValidate className="space-y-4">
              <Field id="block-hero" label="Hero headline" required error={blockErrors["block-hero"]}>
                <TextInput id="block-hero" value={blocks.heroHeadline} error={blockErrors["block-hero"]}
                  onChange={(e) => setBlocks({ ...blocks, heroHeadline: e.target.value })} />
              </Field>
              <Field id="block-hero-sub" label="Hero sub-line" optional>
                <TextInput id="block-hero-sub" value={blocks.heroSub}
                  onChange={(e) => setBlocks({ ...blocks, heroSub: e.target.value })} />
              </Field>
              <Field id="block-story" label="Our story (About page)" required error={blockErrors["block-story"]}>
                <TextArea id="block-story" value={blocks.story} error={blockErrors["block-story"]}
                  onChange={(e) => setBlocks({ ...blocks, story: e.target.value })} />
              </Field>
              <div className="rounded-md border border-line bg-surface/40 px-4 py-2">
                <Toggle label="Announcement bar" checked={announcementOn} onChange={setAnnouncementOn}
                  note="Thin bar above the header on every public page." />
              </div>
              <Field id="block-announcement" label="Announcement text" required={announcementOn} error={blockErrors["block-announcement"]}>
                <TextInput id="block-announcement" value={blocks.announcement} error={blockErrors["block-announcement"]}
                  disabled={!announcementOn} onChange={(e) => setBlocks({ ...blocks, announcement: e.target.value })} />
              </Field>
              <Button type="submit">Save blocks</Button>
            </form>
            <LoadMore shown={blockRecords.length} total={totals.blocks} label="content blocks" pager={blocksPager} />
          </Panel>

          <Panel title="Guest preview">
            <div className="overflow-hidden rounded-lg border border-line">
              {announcementOn && blocks.announcement.trim() && (
                <p className="bg-primary px-4 py-2.5 text-center text-sm font-semibold text-on-primary">{blocks.announcement}</p>
              )}
              <div className="relative">
                <Image src="/images/hero-banner-desktop.webp" alt="Chef grilling over open flame at the Ember & Oak hearth"
                  width={900} height={520} sizes="(max-width: 1024px) 100vw, 560px" className="h-64 w-full object-cover" />
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-secondary/55 px-6 text-center">
                  <p className="font-display text-3xl font-semibold leading-tight text-on-dark sm:text-4xl">{blocks.heroHeadline || "Hero headline"}</p>
                  {blocks.heroSub.trim() && <p className="mt-2 max-w-md text-on-dark/85">{blocks.heroSub}</p>}
                </div>
              </div>
              <div className="bg-surface/60 px-6 py-5">
                <p className="eyebrow">Our story</p>
                <p className="mt-2 leading-relaxed text-ink-muted">{blocks.story || "Your story appears here."}</p>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {tab === "locations" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Location">
              <div className="overflow-hidden rounded-lg border border-line">
                <Image src="/images/location-frontage.webp" alt="Warmly lit restaurant frontage at night"
                  width={900} height={520} sizes="(max-width: 1024px) 100vw, 560px" className="h-52 w-full object-cover" />
                <div className="space-y-1.5 bg-surface/60 px-5 py-4">
                  <p className="font-display text-xl font-semibold">{profile.name} — Downtown</p>
                  <p className="flex items-center gap-2 text-ink-muted"><MapPin className="size-4 shrink-0 text-gold-text" aria-hidden />{profile.address}</p>
                  <p className="text-sm text-ink-muted">{formatPhone(profile.phone)} · {profile.email}</p>
                  <p className="text-sm text-ink-muted">Single location in this demo. Additional locations would each get their own hours, areas and booking book.</p>
                </div>
              </div>
              <h3 className="mb-1 mt-6 font-display text-lg font-semibold">Service periods</h3>
              <div className="divide-y divide-line/60">
                {periods.map((p, i) => (
                  <Toggle key={p.name} label={`${p.name} — ${p.time}`} note={p.days} checked={p.on}
                    onChange={(v) => { setPeriods(periods.map((x, j) => (j === i ? { ...x, on: v } : x))); toast(`${p.name} service ${v ? "switched on" : "switched off"} (demo).`); }} />
                ))}
              </div>
            </Panel>

            <Panel title="Opening hours">
              <ul className="divide-y divide-line/60">
                {hours.map((h, i) => (
                  <li key={h.day} className="grid gap-2 py-3 sm:grid-cols-[110px_1fr_1fr] sm:items-center">
                    <span className="font-semibold">{h.day}{h.quiet && <Badge tone="surface" className="ml-2">Quiet</Badge>}</span>
                    <label className="block">
                      <span className="sr-only">{h.day} venue hours</span>
                      <TextInput id={`hours-venue-${i}`} value={h.venue} aria-label={`${h.day} venue hours`}
                        onChange={(e) => setHours(hours.map((x, j) => (j === i ? { ...x, venue: e.target.value } : x)))} />
                    </label>
                    <label className="block">
                      <span className="sr-only">{h.day} kitchen hours</span>
                      <TextInput id={`hours-kitchen-${i}`} value={h.kitchen} aria-label={`${h.day} kitchen hours`}
                        onChange={(e) => setHours(hours.map((x, j) => (j === i ? { ...x, kitchen: e.target.value } : x)))} />
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-ink-muted">Venue hours first, kitchen hours second. Write “Closed” for a closed day — booking slots follow these hours.</p>
              <Button className="mt-4" onClick={() => toast("Opening hours saved (demo).")}>Save hours</Button>
            </Panel>
          </div>

          <Panel title="Special dates">
            {specialDates.length === 0 ? (
              <EmptyState icon={<CalendarPlus className="size-8" aria-hidden />} title="No special dates"
                line="Holidays and one-off late nights go here. Until then, normal opening hours apply every day." />
            ) : (
              <ul className="divide-y divide-line/60">
                {specialDates.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{s.label} <span className="font-normal text-ink-muted">· {formatDate(s.date)}</span></p>
                      <p className="text-sm text-ink-muted">{s.hours}</p>
                    </div>
                    <Button size="sm" variant="secondary" aria-label={`Remove special date ${s.label}`}
                      onClick={() => { setSpecialDates(specialDates.filter((x) => x.id !== s.id)); toast(`Removed ${s.label} — normal hours apply that day (demo).`); }}>
                      <Trash2 className="size-4" aria-hidden /> Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={addSpecialDate} noValidate className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
              <Field id="special-date" label="Date" required error={specialErrors["special-date"]}>
                <TextInput id="special-date" type="date" min={todayISO()} value={specialForm.date} error={specialErrors["special-date"]}
                  onChange={(e) => setSpecialForm({ ...specialForm, date: e.target.value })} />
              </Field>
              <Field id="special-label" label="Label" required error={specialErrors["special-label"]}>
                <TextInput id="special-label" placeholder="e.g. Christmas Day" value={specialForm.label} error={specialErrors["special-label"]}
                  onChange={(e) => setSpecialForm({ ...specialForm, label: e.target.value })} />
              </Field>
              <Field id="special-hours" label="Hours" required error={specialErrors["special-hours"]}>
                <TextInput id="special-hours" placeholder="e.g. Closed, or 5:00 PM – 1:00 AM" value={specialForm.hours} error={specialErrors["special-hours"]}
                  onChange={(e) => setSpecialForm({ ...specialForm, hours: e.target.value })} />
              </Field>
              <div className="sm:col-span-3"><Button type="submit" variant="secondary"><Plus className="size-4" aria-hidden /> Add special date</Button></div>
            </form>
          </Panel>
        </div>
      )}

      {tab === "gallery" && (
        <Panel title="Gallery manager">
          <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter gallery by category">
            {(["All", ...GALLERY_CATEGORIES] as const satisfies
              readonly GalleryFilter[]).map((c) => (
              <button key={c} type="button" aria-pressed={galleryFilter === c} onClick={() => setGalleryFilter(c)}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-semibold ${galleryFilter === c ? "border-secondary bg-secondary text-on-dark" : "border-line bg-surface/60 hover:border-gold-text"}`}>
                {c} ({c === "All" ? gallery.length : gallery.filter((g) => g.category === c).length})
              </button>
            ))}
          </div>
          {visibleGallery.length === 0 ? (
            <EmptyState icon={<ImageIcon className="size-8" aria-hidden />}
              title={galleryFilter === "All" ? "No photos yet" : `No ${galleryFilter} photos yet`}
              line={galleryFilter === "All"
                ? "Photos you add will appear here and on the public gallery page."
                : "Photos in this category will appear here and on the public gallery page."}
              action={galleryFilter !== "All"
                ? <Button size="sm" variant="secondary" onClick={() => setGalleryFilter("All")}>Show all photos</Button>
                : undefined} />
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visibleGallery.map((g) => (
                <li key={g.id} className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface/40">
                  <Image src={g.src} alt={g.alt} width={640} height={420} sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 400px" className="h-44 w-full object-cover" />
                  <div className="space-y-3 p-4">
                    <Field id={`gallery-caption-${g.id}`} label="Caption">
                      <TextInput id={`gallery-caption-${g.id}`} value={g.caption}
                        onChange={(e) => setGallery(gallery.map((x) => (x.id === g.id ? { ...x, caption: e.target.value } : x)))} />
                    </Field>
                    <Field id={`gallery-category-${g.id}`} label="Category">
                      <SelectInput id={`gallery-category-${g.id}`} value={g.category}
                        onChange={(e) => setGallery(gallery.map((x) => (x.id === g.id ? { ...x, category: e.target.value } : x)))}>
                        {GALLERY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </SelectInput>
                    </Field>
                    <p className="break-all text-[13px] text-ink-muted">{g.src}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <LoadMore shown={gallery.length} total={totals.gallery} label="photos" pager={galleryPager} />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button onClick={() => {
              void Promise.all(gallery.map((g) => updateGalleryItem(g)))
                .then((rs) => { setGallery(rs.map((r) => r.data)); toast(isSample ? "Gallery captions and categories saved (demo)." : "Gallery captions and categories saved."); })
                .catch((e) => toast(apiErrorMessage(e), "error"));
            }}>Save gallery</Button>
            <p className="text-sm text-ink-muted">Captions show under each photo on the public gallery. Alt text stays as written for screen readers.</p>
          </div>
        </Panel>
      )}

      {tab === "faq" && (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Panel title={`Published FAQs (${faqs.length})`}>
            <ul className="divide-y divide-line/60">
              {faqs.map((f) => (
                <li key={f.id} className="flex items-start justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="font-semibold">{f.q}</p>
                    <p className="mt-1 leading-relaxed text-ink-muted">{f.a}</p>
                  </div>
                  <Button size="sm" variant="secondary" aria-label={`Remove FAQ: ${f.q}`}
                    onClick={() => {
                      void deleteFaq(f.id).then(() => {
                        setFaqs(faqs.filter((x) => x.id !== f.id));
                        toast(isSample ? "FAQ removed from the public page (demo)." : "FAQ removed from the public page.");
                      }).catch((e) => toast(apiErrorMessage(e), "error"));
                    }}>
                    <Trash2 className="size-4" aria-hidden /> Remove
                  </Button>
                </li>
              ))}
            </ul>
            <LoadMore shown={faqs.length} total={totals.faqs} label="FAQs" pager={faqsPager} />
          </Panel>
          <Panel title="Add a question">
            <form onSubmit={addFaq} noValidate className="space-y-4">
              <Field id="faq-q" label="Question" required error={faqErrors["faq-q"]}>
                <TextInput id="faq-q" placeholder="e.g. Do you have a children's menu?" value={faqForm.q} error={faqErrors["faq-q"]}
                  onChange={(e) => setFaqForm({ ...faqForm, q: e.target.value })} />
              </Field>
              <Field id="faq-a" label="Answer" required error={faqErrors["faq-a"]}
                hint="Plain, specific, and true today — guests plan around these answers.">
                <TextArea id="faq-a" value={faqForm.a} error={faqErrors["faq-a"]}
                  onChange={(e) => setFaqForm({ ...faqForm, a: e.target.value })} />
              </Field>
              <Button type="submit"><Plus className="size-4" aria-hidden /> Add FAQ</Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === "press" && slotsLoaded && (
        <PressSlotsEditor slots={slots} save={saveSlots} />
      )}

      {tab === "legal" && slotsLoaded && (
        <LegalSlotsEditor slots={slots} save={saveSlots} />
      )}

      {tab === "team" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Team roles">
            {!isSample && teamMembers.length === 0 ? (
              <p className="text-sm text-ink-muted">No team members in the backend yet — add real people with their own words and photos before publishing an About-page team section.</p>
            ) : (
            <ul className="divide-y divide-line/60">
              {(isSample
                ? TEAM_ROLES.map((t) => ({ key: t.role, title: t.role, note: t.note, badge: `${t.count} ${t.count === 1 ? "person" : "people"}` }))
                : teamMembers.map((t) => ({ key: t.id, title: `${t.name} — ${t.roleTitle}`, note: t.bio ?? "", badge: t.isPublished ? "Published" : "Draft" }))
              ).map((t) => (
                <li key={t.key} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="font-semibold">{t.title}</p>
                    <p className="text-sm text-ink-muted">{t.note}</p>
                  </div>
                  <Badge tone="gold">{t.badge}</Badge>
                </li>
              ))}
            </ul>
            )}
            {!isSample && (
              <LoadMore shown={teamMembers.length} total={totals.team} label="team members" pager={teamPager} />
            )}
            <p className="mt-3 text-sm text-ink-muted">
              Roles only — no invented names or biographies. Add real team members with their own words and photos before publishing an About-page team section.
              Open roles ({CAREERS.length}) are managed in the Careers inbox tab.
            </p>
          </Panel>

          <div className="space-y-6">
            <Panel title="Timeline">
              <ol className="relative space-y-5 border-l-2 border-line pl-6">
                {timeline.map((t) => (
                  <li key={t.id} className="relative">
                    <span aria-hidden className="absolute -left-[31px] top-1.5 size-3 rounded-full bg-primary" />
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gold-text">{t.year}</p>
                        <p className="font-display text-lg font-semibold">{t.title}</p>
                        <p className="text-ink-muted">{t.note}</p>
                      </div>
                      <Button size="sm" variant="secondary" aria-label={`Remove timeline entry ${t.title}`}
                        onClick={() => {
                        void deleteTimelineItem(t.id).then(() => {
                          setTimeline(timeline.filter((x) => x.id !== t.id));
                          toast(isSample ? "Timeline entry removed (demo)." : "Timeline entry removed.");
                        }).catch((e) => toast(apiErrorMessage(e), "error"));
                      }}>
                        <Trash2 className="size-4" aria-hidden /> Remove
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
              <LoadMore shown={timeline.length} total={totals.timeline} label="milestones" pager={timelinePager} />
            </Panel>
            <Panel title="Add a milestone">
              <form onSubmit={addTimeline} noValidate className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
                  <Field id="timeline-year" label="Year" required error={timelineErrors["timeline-year"]}>
                    <TextInput id="timeline-year" inputMode="numeric" placeholder="2024" value={timelineForm.year} error={timelineErrors["timeline-year"]}
                      onChange={(e) => setTimelineForm({ ...timelineForm, year: e.target.value })} />
                  </Field>
                  <Field id="timeline-title" label="Title" required error={timelineErrors["timeline-title"]}>
                    <TextInput id="timeline-title" placeholder="e.g. Terrace opens" value={timelineForm.title} error={timelineErrors["timeline-title"]}
                      onChange={(e) => setTimelineForm({ ...timelineForm, title: e.target.value })} />
                  </Field>
                </div>
                <Field id="timeline-note" label="One-line note" required error={timelineErrors["timeline-note"]}>
                  <TextArea id="timeline-note" value={timelineForm.note} error={timelineErrors["timeline-note"]}
                    onChange={(e) => setTimelineForm({ ...timelineForm, note: e.target.value })} />
                </Field>
                <Button type="submit"><Plus className="size-4" aria-hidden /> Add milestone</Button>
              </form>
            </Panel>
          </div>
        </div>
      )}

      {tab === "newsletter" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={isSample ? "Subscribers (sample)" : "Subscribers"} value={newsletterCounts.confirmed.toLocaleString("en-US")} note="Confirmed, double opt-in" tone="good" />
            <StatCard label={isSample ? "New this week (sample)" : "Signups shown"} value={isSample ? "37" : String(signups.length)} note="Across footer, events & checkout" />
            <StatCard label="Pending confirmation" value={String(newsletterCounts.pending)} note="Not mailed until confirmed" tone="warn" />
          </div>
          <Panel title="Recent signups" action={
            <Button size="sm" variant="secondary" onClick={() => {
              downloadCsv(`ember-oak-newsletter-signups_${todayISO()}.csv`,
                [["Email", "Source", "Date", "Consent"], ...signups.map((s) => [s.email, s.source, s.date, s.consent])]);
              toast(isSample ? "Signup list downloaded as CSV (sample data)." : "Signup list downloaded as CSV.");
            }}>Download CSV</Button>
          }>
            <div className="hidden overflow-x-auto rounded-lg border border-line md:block">
              <table className="w-full border-collapse text-[15px]">
                <thead><tr className="border-b border-line">
                  <th scope="col" className={thCls}>Email</th><th scope="col" className={thCls}>Source</th><th scope="col" className={thCls}>Signed up</th><th scope="col" className={thCls}>Consent</th>
                </tr></thead>
                <tbody>
                  {signups.map((s) => (
                    <tr key={s.email} className="border-b border-line/60">
                      <td className={`${tdCls} font-medium`}>{s.email}</td>
                      <td className={tdCls}>{s.source}</td>
                      <td className={tdCls}>{formatDate(s.date)}</td>
                      <td className={tdCls}><Badge tone={s.consent.startsWith("Confirmed") ? "success" : "warning"}>{s.consent}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 md:hidden">
              {signups.map((s) => (
                <li key={s.email} className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface/40 p-4">
                  <Cell label="Email">{s.email}</Cell>
                  <Cell label="Signed up">{formatDate(s.date)}</Cell>
                  <Cell label="Source">{s.source}</Cell>
                  <Cell label="Consent"><Badge tone={s.consent.startsWith("Confirmed") ? "success" : "warning"}>{s.consent}</Badge></Cell>
                </li>
              ))}
            </ul>
            <LoadMore shown={signups.length} total={totals.newsletter} label="signups" pager={newsletterPager} />
            <p className="mt-4 rounded-md border border-line bg-surface/40 px-4 py-3 text-sm text-ink-muted">
              Consent note: every signup is double opt-in — a confirmation email must be clicked before the address joins the list,
              and every campaign carries a one-click unsubscribe. {isSample ? "Pending addresses are never mailed. Sample data shown." : "Pending addresses are never mailed."}
            </p>
          </Panel>
        </div>
      )}

      {tab === "careers" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Open roles" value={String(CAREERS.length)} note={CAREERS.map((c) => c.title).join(" · ")} />
            <StatCard label="New applications" value={String(newApplications)} note="Waiting for a first look" tone={newApplications ? "warn" : "good"} />
            <StatCard label="In interview" value={String(applications.filter((a) => a.status === "Interview").length)} note="Sample pipeline" />
          </div>
          <Panel title="Applications inbox">
            {applications.length === 0 ? (
              <EmptyState icon={<Users className="size-8" aria-hidden />} title="No applications yet"
                line="Applications from the public Careers page land here with the role they applied for." />
            ) : (
              <ul className="divide-y divide-line/60">
                {applications.map((a) => (
                  <li key={a.id} className="grid gap-3 py-4 md:grid-cols-[1fr_220px] md:items-center">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">{a.name} <StatusBadge status={a.status} /></p>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        {a.id} · {a.role} · applied {formatDate(a.applied)} · {a.experience}
                      </p>
                    </div>
                    <Field id={`application-status-${a.id}`} label={`Status for ${a.name}`}>
                      <SelectInput id={`application-status-${a.id}`} value={a.status}
                        onChange={(e) => {
                          const status = e.target.value;
                          if (!isApplicationStatus(status)) return;
                          setApplications(applications.map((x) => (
                            x.id === a.id ? { ...x, status } : x
                          )));
                          toast(`${a.id} moved to ${status} (demo — applicant not emailed).`);
                        }}>
                        {APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </SelectInput>
                    </Field>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm text-ink-muted">Status changes are internal in this demo — no email is sent to applicants. Sample applications only; real CVs would attach here.</p>
          </Panel>
        </div>
      )}
    </div>
  );
}
