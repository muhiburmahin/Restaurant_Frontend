"use client";
import { Download, Search, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Panel, Toggle, downloadCsv, focusFirstInvalid } from "@/features/admin/shared";
import { ThemeGrading } from "@/features/settings/theme-grading";
import { countLabel, money, todayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { CUSTOMERS } from "@/lib/sample/customers";
import { DISHES } from "@/lib/sample/menu";
import { cn } from "@/lib/utils";
import {
  createExport, downloadExportFile, errMessage, isBackendConfigured, saveBlob,
} from "@/features/operations/api";
import {
  DAYS, loadSettings, pauseGuestSite, saveSettings as saveSettingsApi,
  type BooleanSettingKey, type SettingsContext, type SettingsValues,
  type StringSettingKey,
} from "@/features/operations/settings-api";
import type { AccessLevel, StaffRoleLabel } from "@/features/admin/api";

const CONFIGURED = isBackendConfigured();

const INITIAL: SettingsValues = {
  "hours-Monday-closed": true, "hours-Monday-open": "", "hours-Monday-close": "",
  "hours-Tuesday-closed": false, "hours-Tuesday-open": "5:00 PM", "hours-Tuesday-close": "11:00 PM",
  "hours-Wednesday-closed": false, "hours-Wednesday-open": "5:00 PM", "hours-Wednesday-close": "11:00 PM",
  "hours-Thursday-closed": false, "hours-Thursday-open": "5:00 PM", "hours-Thursday-close": "11:00 PM",
  "hours-Friday-closed": false, "hours-Friday-open": "5:00 PM", "hours-Friday-close": "12:00 AM",
  "hours-Saturday-closed": false, "hours-Saturday-open": "11:00 AM", "hours-Saturday-close": "12:00 AM",
  "hours-Sunday-closed": false, "hours-Sunday-open": "11:00 AM", "hours-Sunday-close": "10:00 PM",
  depositPerGuest: String(RESTAURANT.depositPerGuest), depositThreshold: String(RESTAURANT.depositThreshold),
  cancellationHours: String(RESTAURANT.cancellationWindowHours), bookingWindowDays: String(RESTAURANT.bookingWindowDays),
  maxParty: String(RESTAURANT.maxOnlinePartySize),
  orderingOn: true, reservationsOn: true, taxRate: "8.875", tipPresets: RESTAURANT.tipPresets.join(", "), commissionRate: "25", cardFeeRate: "2.9",
  notifyBookingSms: true, notifyBookingEmail: true, notifyOrderReady: true, notifyEnquiry: true, notifyReview: false, notifySoldOut: true,
  locationName: RESTAURANT.name, locationAddress: RESTAURANT.address, locationPhone: RESTAURANT.phone, locationEmail: RESTAURANT.email,
  theme: "charcoal-gold-cream",
};
type SectionId =
  | "hours" | "policies" | "ordering" | "notifications"
  | "roles" | "locations" | "theme" | "data";
const SECTIONS: { id: SectionId; label: string; keywords: string; count: number }[] = [
  { id: "hours", label: "Opening hours", keywords: "hours monday closed kitchen venue", count: 7 },
  { id: "policies", label: "Booking policies", keywords: "deposit cancellation party booking window", count: 5 },
  { id: "ordering", label: "Ordering, tax & commission", keywords: "ordering tax tip commission card fee marketplace", count: 6 },
  { id: "notifications", label: "Notifications", keywords: "sms email alerts enquiry review", count: 6 },
  { id: "roles", label: "Staff roles", keywords: "staff roles permissions owner manager host kitchen deny", count: 4 },
  { id: "locations", label: "Location", keywords: "address phone email location", count: 4 },
  { id: "theme", label: "Theme colours", keywords: "theme colour color charcoal gold cream preset", count: 6 },
  { id: "data", label: "Data & danger zone", keywords: "export download delete danger backup", count: 3 },
];
const ROLES = ["Owner", "Manager", "Host", "Kitchen"] as const satisfies
  readonly StaffRoleLabel[];
const MODULES = [
  "Dashboard", "Reservations", "Orders", "Menu", "Customers", "Reports", "Settings",
] as const;
type SettingsModule = (typeof MODULES)[number];
type RoleMatrix = Record<StaffRoleLabel, Record<SettingsModule, AccessLevel>>;
const ACCESS_LEVELS = ["No access", "View", "Edit"] as const satisfies
  readonly AccessLevel[];
const isAccessLevel = (v: string): v is AccessLevel =>
  ACCESS_LEVELS.some((level) => level === v);
const DEFAULT_MATRIX: RoleMatrix = {
  Owner: {
    Dashboard: "Edit", Reservations: "Edit", Orders: "Edit", Menu: "Edit",
    Customers: "Edit", Reports: "Edit", Settings: "Edit",
  },
  Manager: { Dashboard: "View", Reservations: "Edit", Orders: "Edit", Menu: "Edit", Customers: "View", Reports: "View", Settings: "No access" },
  Host: { Dashboard: "View", Reservations: "Edit", Orders: "View", Menu: "View", Customers: "No access", Reports: "No access", Settings: "No access" },
  Kitchen: { Dashboard: "No access", Reservations: "No access", Orders: "Edit", Menu: "Edit", Customers: "No access", Reports: "No access", Settings: "No access" },
};

export default function AdminSettingsPage() {
  const { toast } = useToast();
  const [saved, setSaved] = useState(INITIAL);
  const [values, setValues] = useState(INITIAL);
  const [matrix, setMatrix] = useState(DEFAULT_MATRIX);
  const [savedMatrix, setSavedMatrix] = useState(DEFAULT_MATRIX);
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<SectionId>("hours");
  const [danger, setDanger] = useState<"pause" | "reset" | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(CONFIGURED);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [settingsCtx, setSettingsCtx] = useState<SettingsContext | null>(null);

  useEffect(() => {
    if (!CONFIGURED) return;
    let cancelled = false;
    loadSettings(INITIAL)
      .then((d) => {
        if (cancelled) return;
        setSaved(d.values);
        setValues(d.values);
        setSettingsCtx(d.ctx);
        setLoadErrors(d.errors);
      })
      .catch((e) => { if (!cancelled) setLoadErrors([errMessage(e)]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const savedEntries = new Map(Object.entries(saved));
  const dirtyKeys = Object.entries(values)
    .filter(([k, v]) => v !== savedEntries.get(k));
  const matrixDirty = JSON.stringify(matrix) !== JSON.stringify(savedMatrix);
  const dirtyCount = dirtyKeys.length + (matrixDirty ? 1 : 0);
  // Toasts must clear this page's fixed unsaved-changes bar (it wraps to two
  // rows at 390px); publish its measured height as the toast offset.
  const hasUnsaved = dirtyCount > 0;
  const unsavedBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = unsavedBarRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--toast-offset", `${bar.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => { observer.disconnect(); root.style.removeProperty("--toast-offset"); };
  }, [hasUnsaved]);
  const set = <K extends keyof SettingsValues>(k: K, v: SettingsValues[K]) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((s) => {
      const id = `set-${k}`;
      if (!s[id]) return s;
      const n = { ...s };
      delete n[id];
      return n;
    });
  };
  const str = (k: StringSettingKey): string => values[k];
  const bool = (k: BooleanSettingKey): boolean => values[k];

  const visible = useMemo(() => SECTIONS.filter((s) =>
    (s.label + " " + s.keywords).toLowerCase().includes(query.trim().toLowerCase())), [query]);
  const active = visible.some((s) => s.id === section) ? section : visible[0]?.id;

  const textField = (k: StringSettingKey, label: string, hint?: string, type = "text") => (
    <Field id={`set-${k}`} label={label} hint={hint} error={errors[`set-${k}`]}>
      <TextInput id={`set-${k}`} type={type} autoComplete="off"
        inputMode={type === "number" ? (["depositThreshold", "cancellationHours", "bookingWindowDays", "maxParty"].includes(k) ? "numeric" : "decimal") : type === "tel" ? "tel" : type === "email" ? "email" : undefined}
        value={str(k)} error={errors[`set-${k}`]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );

  // Exact validation on save — invalid numbers/times/contact details must
  // never reach the guest site silently (QA batch 17: tax rate -5 saved).
  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    const num = (k: StringSettingKey, label: string, min: number, max: number, whole = false) => {
      const raw = str(k).trim();
      const v = Number(raw);
      if (!raw || Number.isNaN(v)) errs[`set-${k}`] = `Enter ${label} as a number between ${min} and ${max}.`;
      else if (whole && !Number.isInteger(v)) errs[`set-${k}`] = `${label[0].toUpperCase()}${label.slice(1)} must be a whole number between ${min} and ${max}.`;
      else if (v < min || v > max) errs[`set-${k}`] = `${label[0].toUpperCase()}${label.slice(1)} must be between ${min} and ${max} — ${raw} is outside that range.`;
    };
    num("depositPerGuest", "the deposit per guest ($)", 0, 500);
    num("depositThreshold", "the deposit party size", 1, 50, true);
    num("cancellationHours", "the free cancellation window (hours)", 0, 720);
    num("bookingWindowDays", "the booking window (days)", 1, 365, true);
    num("maxParty", "the max online party size", 1, 50, true);
    num("taxRate", "the tax rate (%)", 0, 30);
    num("commissionRate", "the marketplace commission assumption (%)", 0, 100);
    num("cardFeeRate", "the card fee rate (%)", 0, 20);
    const tips = str("tipPresets").split(",").map((t) => t.trim()).filter(Boolean);
    if (!tips.length || tips.some((t) => Number.isNaN(Number(t)) || Number(t) < 0 || Number(t) > 100))
      errs["set-tipPresets"] = "Enter tip presets as comma-separated percentages between 0 and 100, e.g. 15, 18, 20.";
    const timeOk = (v: string) => /^(1[0-2]|0?[1-9])(:[0-5]\d)?\s*(AM|PM)$/i.test(v.trim()) || /^([01]?\d|2[0-3]):[0-5]\d$/.test(v.trim());
    for (const day of DAYS) {
      if (bool(`hours-${day}-closed`)) continue;
      for (const part of ["open", "close"] as const) {
        const v = str(`hours-${day}-${part}`);
        if (!timeOk(v)) errs[`set-hours-${day}-${part}`] = `Enter ${day} ${part === "open" ? "opening" : "closing"} time like 5:00 PM, or mark ${day} closed.`;
      }
    }
    if (str("locationName").trim().length < 2) errs["set-locationName"] = "Enter the restaurant name (at least 2 characters).";
    if (str("locationAddress").trim().length < 5) errs["set-locationAddress"] = "Enter the street address guests use for directions.";
    if (str("locationPhone").replace(/\D/g, "").length < 7) errs["set-locationPhone"] = "Enter a phone number with at least 7 digits — guests call this number.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str("locationEmail").trim())) errs["set-locationEmail"] = "Enter a valid email, e.g. hello@emberandoak.example.";
    return errs;
  }

  const SECTION_OF = (id: string): SectionId =>
    id.startsWith("set-hours-") ? "hours"
    : ["set-depositPerGuest", "set-depositThreshold", "set-cancellationHours", "set-bookingWindowDays", "set-maxParty"].includes(id) ? "policies"
    : ["set-taxRate", "set-tipPresets", "set-commissionRate", "set-cardFeeRate"].includes(id) ? "ordering"
    : "locations";

  function saveSettings() {
    const errs = validate();
    setErrors(errs);
    const order = Object.keys(errs);
    if (order.length) {
      setQuery("");
      setSection(SECTION_OF(order[0]));
      toast(`Settings not saved — fix ${order.length} highlighted field${order.length > 1 ? "s" : ""} first.`, "error");
      // Focus after the section switch renders the field.
      requestAnimationFrame(() => focusFirstInvalid(errs, order));
      return;
    }
    if (CONFIGURED) {
      if (!settingsCtx) { toast("Settings are still loading — try again in a moment.", "error"); return; }
      setSaving(true);
      saveSettingsApi(values, settingsCtx)
        .then((nextCtx) => {
          setSettingsCtx(nextCtx);
          setSaved(values);
          if (matrixDirty) {
            toast("Settings saved. Staff-role changes were not saved — role permissions have no backend endpoint in this scope.", "error");
          } else {
            toast(`Settings saved (${dirtyCount} change${dirtyCount > 1 ? "s" : ""}). Guest site updated.`);
          }
        })
        .catch((e) => toast(errMessage(e), "error"))
        .finally(() => setSaving(false));
      return;
    }
    setSaved(values); setSavedMatrix(matrix);
    toast(`Settings saved (${dirtyCount} change${dirtyCount > 1 ? "s" : ""}). Guest site updated.`);
  }
  const toggleField = (k: BooleanSettingKey, label: string, note?: string) => (
    <Toggle label={label} note={note} checked={bool(k)} onChange={(v) => set(k, v)} />
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-24">
      <AdminHead eyebrow="Settings" title="Restaurant settings"
        line="Everything guests see — hours, policies, prices policy — is edited here, with a guest preview before you save."
        action={!CONFIGURED ? <SampleBadge /> : undefined} />
      {loading && <p role="status" className="text-sm text-ink-muted">Loading settings…</p>}
      {loadErrors.length > 0 && (
        <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Some settings could not be loaded: {loadErrors.join(" · ")}
        </p>
      )}

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
        <label htmlFor="settings-search" className="sr-only">Search settings</label>
        <TextInput id="settings-search" type="search" autoComplete="off" placeholder="Try “deposit” or “tax”…" className="pl-11"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
        <nav aria-label="Settings sections" className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {visible.map((s) => (
            <button key={s.id} type="button" onClick={() => setSection(s.id)} aria-pressed={active === s.id}
              className={cn("flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-md px-4 text-left text-[15px] font-semibold",
                active === s.id ? "bg-secondary text-on-dark" : "border border-line bg-surface/60 hover:border-gold-text")}>
              {s.label}
              <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-bold", active === s.id ? "bg-primary text-on-primary" : "bg-surface text-ink-muted")}>{s.count}</span>
            </button>
          ))}
          {visible.length === 0 && <p className="text-sm text-ink-muted">No settings match “{query}”.</p>}
        </nav>

        <div className="min-w-0 space-y-6">
          {visible.length === 0 && (
            <EmptyState icon={<SettingsIcon className="size-8" aria-hidden />} title="No settings found"
              line={`Nothing matches “${query}”. Try “hours”, “deposit”, “tax” or “roles”.`}
              action={<Button size="sm" variant="secondary" onClick={() => setQuery("")}>Clear search</Button>} />
          )}

          {active === "hours" && (
            <Panel title="Opening hours (venue)">
              <ul className="divide-y divide-line">
                {DAYS.map((day) => (
                  <li key={day} className="grid items-end gap-3 py-3 sm:grid-cols-[130px_1fr_1fr_auto]">
                    <p className="pb-3 font-semibold">{day}{day === "Monday" && <Badge tone="warning" className="ml-2">Closed day</Badge>}</p>
                    <Field id={`set-hours-${day}-open`} label="Opens" error={errors[`set-hours-${day}-open`]}>
                      <TextInput id={`set-hours-${day}-open`} aria-label={`${day} opens`} value={str(`hours-${day}-open`)} error={errors[`set-hours-${day}-open`]} disabled={bool(`hours-${day}-closed`)}
                        placeholder="5:00 PM" onChange={(e) => set(`hours-${day}-open`, e.target.value)} />
                    </Field>
                    <Field id={`set-hours-${day}-close`} label="Closes" error={errors[`set-hours-${day}-close`]}>
                      <TextInput id={`set-hours-${day}-close`} aria-label={`${day} closes`} value={str(`hours-${day}-close`)} error={errors[`set-hours-${day}-close`]} disabled={bool(`hours-${day}-closed`)}
                        placeholder="11:00 PM" onChange={(e) => set(`hours-${day}-close`, e.target.value)} />
                    </Field>
                    <Toggle label="Closed" ariaLabel={`Closed on ${day}`} checked={bool(`hours-${day}-closed`)} onChange={(v) => set(`hours-${day}-closed`, v)} />
                  </li>
                ))}
              </ul>
              <p className="mt-3 rounded-md bg-surface/70 px-4 py-3 text-sm">
                Guest preview: {DAYS.map((d) => `${d.slice(0, 3)} ${bool(`hours-${d}-closed`) ? "Closed" : `${str(`hours-${d}-open`)}–${str(`hours-${d}-close`)}`}`).join(" · ")}
              </p>
            </Panel>
          )}

          {active === "policies" && (
            <Panel title="Booking policies">
              <div className="grid gap-4 sm:grid-cols-2">
                {textField("depositPerGuest", "Deposit per guest ($)", "Pre-authorised hold, not a charge.", "number")}
                {textField("depositThreshold", "Deposit from party size", "Parties this size and up; Chef's Counter always.", "number")}
                {textField("cancellationHours", "Free cancellation window (hours)", undefined, "number")}
                {textField("bookingWindowDays", "Booking window (days ahead)", undefined, "number")}
                {textField("maxParty", "Max online party size", "Larger parties go to Private Dining.", "number")}
              </div>
              <p className="mt-4 rounded-md bg-surface/70 px-4 py-3 text-sm" aria-live="polite">
                Guest preview: “Parties of {str("depositThreshold")}+ and the Chef&apos;s Counter: {money(Number(str("depositPerGuest")) || 0)} per guest,
                pre-authorised at booking. Cancel free up to {countLabel(Number(str("cancellationHours")), "hour")} before; a no-show forfeits the deposit.
                Bookings open {countLabel(Number(str("bookingWindowDays")), "day")} ahead; parties over {str("maxParty")} go through Private Dining.”
              </p>
            </Panel>
          )}

          {active === "ordering" && (
            <Panel title="Ordering, tax, tip & commission assumption">
              {toggleField("orderingOn", "Online ordering", "Pickup and delivery checkout.")}
              {toggleField("reservationsOn", "Online reservations", "Table booking and waitlist.")}
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {textField("taxRate", "Tax rate (%)", "Applied to food & drink subtotal.", "number")}
                {textField("tipPresets", "Tip presets (%)", "Comma-separated, shown at checkout.")}
                {textField("commissionRate", "Marketplace commission assumption (%)", "Only for the Reports “saved” maths — you pay 0% marketplace commission direct.", "number")}
                {textField("cardFeeRate", "Card fee rate (%)", "Subtracted in the saved formula.", "number")}
              </div>
              <p className="mt-4 rounded-md bg-surface/70 px-4 py-3 text-sm">
                Reports formula with these numbers: saved = (commissionable base × {str("commissionRate")}%) − card fees at {str("cardFeeRate")}%.
                Guest checkout shows tax {str("taxRate")}% and tip presets {str("tipPresets")}.
              </p>
            </Panel>
          )}

          {active === "notifications" && (
            <Panel title="Notifications">
              {toggleField("notifyBookingSms", "Booking SMS to guest", "Confirmation, reminder and waitlist texts.")}
              {toggleField("notifyBookingEmail", "Booking email to guest", "Confirmation and modify/cancel link.")}
              {toggleField("notifyOrderReady", "Order-ready text", "Pickup code / driver ETA.")}
              {toggleField("notifyEnquiry", "New enquiry alert to owner", "Starts the 4-hour reply SLA clock.")}
              {toggleField("notifyReview", "New review alert", "Pending reviews needing moderation.")}
              {toggleField("notifySoldOut", "Sold-out (86) alert", "When the kitchen 86's a dish.")}
              <p className="mt-3 text-sm text-ink-muted">Templates use your restaurant name and phone automatically; guests only get marketing with recorded consent.</p>
            </Panel>
          )}

          {active === "roles" && (
            <Panel title="Staff roles — deny by default">
              <p className="mb-4 text-sm text-ink-muted">Staff see only what you grant, per module and action. New staff start with No access everywhere.</p>
              <div className="hidden overflow-x-auto rounded-md border border-line md:block">
                <table className="w-full border-collapse text-[15px]">
                  <thead><tr className="border-b border-line">
                    <th scope="col" className="bg-surface px-4 py-3 text-left text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">Module</th>
                    {ROLES.map((r) => <th scope="col" key={r} className="bg-surface px-4 py-3 text-left text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">{r}</th>)}
                  </tr></thead>
                  <tbody>
                    {MODULES.map((m) => (
                      <tr key={m} className="border-b border-line/60 last:border-0">
                        <th scope="row" className="px-4 py-2.5 text-left font-medium">{m}</th>
                        {ROLES.map((r) => (
                          <td key={r} className="px-4 py-2.5">
                            <label className="sr-only" htmlFor={`role-${r}-${m}`}>{r} access to {m}</label>
                            <SelectInput id={`role-${r}-${m}`} className="min-h-11 px-3 py-2" value={matrix[r][m]} disabled={r === "Owner"}
                              onChange={(e) => {
                                const level = e.target.value;
                                if (isAccessLevel(level)) {
                                  setMatrix({ ...matrix, [r]: { ...matrix[r], [m]: level } });
                                }
                              }}>
                              {ACCESS_LEVELS.map((o) => <option key={o} value={o}>{o}</option>)}
                            </SelectInput>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-5 md:hidden">
                {ROLES.map((r) => (
                  <div key={r}>
                    <h3 className="font-display text-lg font-semibold">{r}</h3>
                    <ul className="mt-2 divide-y divide-line">
                      {MODULES.map((m) => (
                        <li key={m} className="flex items-center justify-between gap-3 py-2">
                          <span className="font-medium">{m}</span>
                          <label className="sr-only" htmlFor={`m-role-${r}-${m}`}>{r} access to {m}</label>
                          <SelectInput id={`m-role-${r}-${m}`} className="min-h-11 w-36 px-3 py-2" value={matrix[r][m]} disabled={r === "Owner"}
                            onChange={(e) => {
                                const level = e.target.value;
                                if (isAccessLevel(level)) {
                                  setMatrix({ ...matrix, [r]: { ...matrix[r], [m]: level } });
                                }
                              }}>
                            {ACCESS_LEVELS.map((o) => <option key={o} value={o}>{o}</option>)}
                          </SelectInput>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-sm text-ink-muted">Owner always has full access. Production gaps noted for launch: 2FA/sessions, payout ledger, blackout dates, backup/restore.</p>
            </Panel>
          )}

          {active === "locations" && (
            <Panel title="Location">
              <div className="grid gap-4 sm:grid-cols-2">
                {textField("locationName", "Restaurant name")}
                {textField("locationAddress", "Address")}
                {textField("locationPhone", "Phone", undefined, "tel")}
                {textField("locationEmail", "Email", undefined, "email")}
              </div>
              <p className="mt-4 rounded-md bg-surface/70 px-4 py-3 text-sm">
                Guest preview (footer & Visit): {str("locationName")} · {str("locationAddress")} · {str("locationPhone")} · {str("locationEmail")}
              </p>
            </Panel>
          )}

          {active === "theme" && (
            <Panel title="Colour grading & theme">
              <ThemeGrading />
            </Panel>
          )}

          {active === "data" && (
            <>
              <Panel title="Export your data">
                <p className="text-sm text-ink-muted">You own your guest, menu and order data — export it anytime, no lock-in.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={async () => {
                    if (CONFIGURED) {
                      try {
                        const job = await createExport("Customers");
                        const { blob, filename } = await downloadExportFile(job.id);
                        saveBlob(blob, filename);
                        toast("Customers CSV downloaded.");
                      } catch (e) { toast(errMessage(e), "error"); }
                      return;
                    }
                    downloadCsv(`ember-oak-customers_${todayISO()}.csv`, [
                      ["Name", "Phone", "Email", "Visits", "Lifetime spend", "Points"],
                      ...CUSTOMERS.map((c) => [c.name, c.phone, c.email, c.visits, c.lifetimeSpend, c.loyaltyPoints]),
                    ]);
                    toast("Customers CSV downloaded.");
                  }}><Download className="size-4" aria-hidden /> Customers CSV</Button>
                  <Button size="sm" variant="secondary" onClick={() => {
                    if (CONFIGURED) {
                      toast("The backend has no menu export type (orders, reservations, customers, gift-cards, payments, enquiries, reviews only).", "error");
                      return;
                    }
                    downloadCsv(`ember-oak-menu_${todayISO()}.csv`, [
                      ["Dish", "Category", "Price", "Cost", "Sold out"],
                      ...DISHES.map((d) => [d.name, d.category, d.price, d.costPrice ?? "", d.isSoldOut ? "Yes" : "No"]),
                    ]);
                    toast("Menu CSV downloaded.");
                  }}><Download className="size-4" aria-hidden /> Menu CSV</Button>
                </div>
              </Panel>
              <section className="rounded-lg border border-error/50 bg-error/5 p-5 sm:p-6" aria-label="Danger zone">
                <h2 className="font-display text-xl font-semibold text-error">Danger zone</h2>
                <p className="mt-2 text-ink-muted">Pausing the guest site hides booking and ordering behind a “back soon” page. Resetting demo data restores the sample book. Both ask for confirmation.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="destructive" onClick={() => setDanger("pause")}>Pause guest site</Button>
                  <Button size="sm" variant="secondary" onClick={() => setDanger("reset")}>Reset demo data</Button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {dirtyCount > 0 && (
        <div ref={unsavedBarRef} className="fixed inset-x-0 bottom-0 z-[70] border-t border-line bg-background/95 px-5 py-3 shadow-lg backdrop-blur" role="region" aria-label="Unsaved changes">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <p className="font-semibold" aria-live="polite">{dirtyCount} unsaved change{dirtyCount > 1 ? "s" : ""}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => {
                setValues(saved); setMatrix(savedMatrix); setErrors({});
                toast("Changes discarded — back to the saved settings.");
              }}>Discard</Button>
              <Button size="sm" onClick={saveSettings} loading={saving}>Save changes</Button>
            </div>
          </div>
        </div>
      )}

      {danger && (
        <Modal title={danger === "pause" ? "Pause the guest site?" : "Reset demo data?"} onClose={() => setDanger(null)}>
          <div className="space-y-4">
            <p className="text-ink-muted">
              {danger === "pause"
                ? "Guests will see a “back soon” page and cannot book or order until you unpause. Existing bookings and orders are untouched."
                : "Sample reservations, orders, customers and reviews return to their starting state. This demo stores nothing, so nothing real is lost."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" onClick={async () => {
                if (CONFIGURED) {
                  if (danger === "reset") {
                    toast("Demo-data reset has no backend endpoint — live data is never reset from here.", "error");
                    setDanger(null);
                    return;
                  }
                  if (!settingsCtx) { toast("Settings are still loading.", "error"); return; }
                  try {
                    setSettingsCtx(await pauseGuestSite(settingsCtx));
                    toast("Guest site paused — ordering paused and reservations closed.");
                  } catch (e) { toast(errMessage(e), "error"); }
                  setDanger(null);
                  return;
                }
                toast(danger === "pause" ? "Guest site paused (demo) — unpause anytime from here." : "Demo data reset to the sample book.");
                setDanger(null);
              }}>{danger === "pause" ? "Yes, pause site" : "Yes, reset demo"}</Button>
              <Button variant="secondary" onClick={() => setDanger(null)}>Cancel</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
