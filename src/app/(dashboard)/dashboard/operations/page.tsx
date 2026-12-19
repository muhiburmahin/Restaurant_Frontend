"use client";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Armchair, CheckCircle2, ClipboardCheck, Download, FileDown, ImagePlus, Mail,
  Pencil, Plus, RotateCcw, TicketPercent, Truck,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  AdminHead, Cell, FilterTabs, Panel, StatCard, StatusBadge, Toggle,
  downloadCsv, focusFirstInvalid,
} from "@/features/admin/shared";
import { DataTable } from "@/features/dashboard/data-table";
import { TruncationNote } from "@/features/dashboard/admin-ui";
import { countLabel, formatDate, formatFileSize, formatPercent, formatPhone, todayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { GALLERY } from "@/lib/sample/gallery";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";
import { cn } from "@/lib/utils";
import {
  createExport, downloadExportFile, errMessage, isBackendConfigured,
  lookup, saveBlob, uploadMedia, type ExportJobView, type ExportLabel,
  type Rec,
} from "@/features/operations/api";
import {
  createCheckItem, createPromo, createSupplier, createTable,
  fetchAuditPage, fetchExportsPage, fetchMediaPage, fetchMessagesPage,
  fetchNotifLogsPage, fetchPromosPage, fetchSuppliersPage, fetchTemplatesPage,
  loadOperations,
  mapCheck, mapMedia, mapPromo, mapSupplier, mapTable, mapTemplate,
  saveFlag, setCheckDone, setPromoActive, setTableActive, updateTemplate,
  type FeatureFlagId, type TableStatus,
} from "@/features/operations/operations-api";

/**
 * Operations — backend-module coverage page (dining areas/tables, suppliers,
 * checklists, feature flags, audit log, notifications, media, promo codes,
 * contact messages, consent records, export jobs).
 * System-consistent module — no design frame in handover; built from the
 * shared admin tokens/components. Sample data only until the operations
 * endpoints are connected.
 */

type Tab = "areas" | "suppliers" | "checklist" | "flags" | "audit"
  | "notifications" | "media" | "promos" | "messages" | "exports";

/* ---------- Dining areas & tables ---------- */
const TABLE_STATUSES = [
  "Available", "Occupied", "Reserved", "Out of service",
] as const satisfies readonly TableStatus[];
const isTableStatus = (v: string): v is TableStatus =>
  TABLE_STATUSES.some((status) => status === v);
interface DiningTable { id: string; label: string; area: string; areaId?: string; capacity: number; status: TableStatus; note?: string }
const TABLE_TONE: Record<TableStatus, "success" | "warning" | "info" | "error"> = {
  Available: "success", Occupied: "warning", Reserved: "info", "Out of service": "error",
};
const INITIAL_TABLES: DiningTable[] = [
  { id: "t1", label: "T1", area: "Dining Room", capacity: 2, status: "Occupied" },
  { id: "t2", label: "T2", area: "Dining Room", capacity: 2, status: "Available" },
  { id: "t3", label: "T3", area: "Dining Room", capacity: 4, status: "Reserved", note: "7:30 PM · Kim, party of 4" },
  { id: "t4", label: "T4", area: "Dining Room", capacity: 4, status: "Available", note: "Joins with T5" },
  { id: "t5", label: "T5", area: "Dining Room", capacity: 4, status: "Available", note: "Joins with T4" },
  { id: "t6", label: "T6", area: "Dining Room", capacity: 6, status: "Occupied" },
  { id: "c1", label: "C1", area: "Chef's Counter", capacity: 2, status: "Reserved", note: "8:00 PM · tasting" },
  { id: "c2", label: "C2", area: "Chef's Counter", capacity: 2, status: "Available" },
  { id: "b1", label: "B1", area: "Hearth Bar", capacity: 2, status: "Available" },
  { id: "b2", label: "B2", area: "Hearth Bar", capacity: 3, status: "Occupied" },
  { id: "p1", label: "P1", area: "Terrace", capacity: 4, status: "Available" },
  { id: "p2", label: "P2", area: "Terrace", capacity: 4, status: "Out of service", note: "Wobbly leg — repair booked" },
];
const AREA_NOTES: Record<string, string> = {
  "Dining Room": "Main room · step-free access",
  "Chef's Counter": "Tasting seats at the hearth",
  "Hearth Bar": "Walk-ins first, 0% spritz on pour",
  "Terrace": "Weather permitting · heaters from October",
};
const INITIAL_AREAS = RESTAURANT.areas.map((name, i) => ({
  id: `area-${i}`, name, note: AREA_NOTES[name] ?? "", capacity: 0,
}));
const INITIAL_COMBINATIONS = [
  { id: "combo-1", name: "T4 + T5", note: "Joins for parties of 7–8 in the Dining Room." },
  { id: "combo-2", name: "P1 + P2", note: "Terrace pair for 8 when P2 is back in service." },
  { id: "combo-3", name: "C1 + C2", note: "Chef's Counter books as one party of 4 for tastings." },
];
const tableSchema = z.object({
  label: z.string().trim().min(1, "Give the table a label, e.g. T7 — hosts call it by this name.")
    .max(8, "Keep the label under 8 characters, e.g. T7 or P3."),
  area: z.string().min(1, "Choose which dining area this table sits in."),
  capacity: z.coerce.number({ message: "Enter how many guests this table seats, e.g. 4." })
    .int("Capacity must be a whole number of seats.")
    .min(1, "A table seats at least 1 guest.")
    .max(20, "That is a banquet, not a table — capacity maxes out at 20; use a private suite instead."),
  status: z.enum(["Available", "Occupied", "Reserved", "Out of service"]),
});

/** Form state: capacity stays text until tableSchema coerces it. */
interface TableForm { label: string; area: string; capacity: string; status: TableStatus }

/* ---------- Suppliers ---------- */
interface Supplier { id: string; name: string; category: string; contact: string; email: string; phone: string; terms: string }
const SUPPLIER_CATEGORIES = ["Produce", "Meat & poultry", "Seafood", "Dairy", "Dry goods", "Beverages", "Equipment & repairs"] as const;
const INITIAL_SUPPLIERS: Supplier[] = [
  { id: "sup1", name: "Hearthside Farms", category: "Produce", contact: "Ruth Adeyemi", email: "orders@hearthside.example", phone: "(555) 010-4410", terms: "Net 14 · Tue/Fri delivery" },
  { id: "sup2", name: "Oakline Meats", category: "Meat & poultry", contact: "Sam Whitaker", email: "sam@oakline.example", phone: "(555) 010-4411", terms: "Net 7 · Mon/Thu delivery" },
  { id: "sup3", name: "Cedar Coast Seafood", category: "Seafood", contact: "Lena Moreau", email: "lena@cedarcoast.example", phone: "(555) 010-4412", terms: "Pay on delivery · daily 6 AM" },
  { id: "sup4", name: "Ember & Vine Distributors", category: "Beverages", contact: "Alex Park", email: "alex@embervine.example", phone: "(555) 010-4413", terms: "Net 30 · Wed delivery" },
  { id: "sup5", name: "Stoneware Supply Co.", category: "Equipment & repairs", contact: "June Okafor", email: "service@stoneware.example", phone: "(555) 010-4414", terms: "Net 30 · call-out in 24 hrs" },
];
const supplierSchema = z.object({
  name: z.string().trim().min(2, "Enter the supplier's business name (at least 2 characters)."),
  category: z.enum(SUPPLIER_CATEGORIES, { message: "Choose what this supplier provides." }),
  contact: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  terms: z.string().trim().min(3, "Note the payment/delivery terms, e.g. “Net 14 · Tue/Fri delivery”."),
});

type SupplierForm = z.infer<typeof supplierSchema>;

/* ---------- Checklist ---------- */
interface CheckItem { id: string; list: "opening" | "closing"; label: string; done: boolean }
const INITIAL_CHECKS: CheckItem[] = [
  { id: "ck1", list: "opening", label: "Hearth lit and at temperature", done: true },
  { id: "ck2", list: "opening", label: "Tonight's reservations reviewed with host", done: true },
  { id: "ck3", list: "opening", label: "86 board updated (sold-out dishes)", done: true },
  { id: "ck4", list: "opening", label: "Terrace heaters checked", done: false },
  { id: "ck5", list: "opening", label: "Bar garnish and 0% spritz batch prepped", done: false },
  { id: "ck6", list: "closing", label: "Till counted and card batch settled", done: false },
  { id: "ck7", list: "closing", label: "Hearth damped, ash bin emptied", done: false },
  { id: "ck8", list: "closing", label: "Walk-in temps logged", done: false },
  { id: "ck9", list: "closing", label: "Tomorrow's prep list written", done: false },
];
const checkItemSchema = z.object({
  label: z.string().trim().min(4, "Describe the task in at least 4 characters, e.g. “Polish terrace glassware”.")
    .max(90, "Keep the task under 90 characters so it fits the checklist."),
  list: z.enum(["opening", "closing"], { message: "Choose whether this is an opening or closing task." }),
});

type CheckForm = z.infer<typeof checkItemSchema>;

/* ---------- Feature flags ---------- */
interface Flag { id: FeatureFlagId; label: string; note: string; on: boolean }
const INITIAL_FLAGS: Flag[] = [
  { id: "online-ordering", label: "Online ordering", note: "Pickup and delivery checkout on the public site. Off = menu stays browsable, ordering buttons hide.", on: true },
  { id: "waitlist-sms", label: "Waitlist SMS", note: "Text guests when their table is nearly ready. Needs SMS consent on the guest record.", on: true },
  { id: "loyalty", label: "Loyalty points", note: "Earn 1 pt per $1, redeem 500 pts = $25. Off pauses earning; balances stay redeemable.", on: true },
  { id: "gift-cards", label: "Gift cards", note: "Sell and redeem digital gift cards at checkout and in person.", on: false },
  { id: "owner-roi", label: "Owner ROI dashboard", note: "Direct-vs-marketplace savings, commission avoided and repeat-guest revenue on Reports.", on: true },
];

/* ---------- Audit log ---------- */
interface AuditEntry { id: string; time: string; actor: string; action: string; entity: string }
const AUDIT_LOG: AuditEntry[] = [
  { id: "a1", time: "Today, 6:58 PM", actor: "Marcus Reid (Manager)", action: "Marked dish sold out", entity: "Menu · 12-Hour Short Rib" },
  { id: "a2", time: "Today, 6:41 PM", actor: "Sofia Lane (Host)", action: "Seated reservation", entity: "Reservation EO-RES-7324" },
  { id: "a3", time: "Today, 5:17 PM", actor: "Elena Brooks (Owner)", action: "Created promo code", entity: "Promo · EMBER10" },
  { id: "a4", time: "Today, 4:02 PM", actor: "Dev Patel (Kitchen)", action: "Updated prep time 20 → 25 min", entity: "Menu · Ember Steak" },
  { id: "a5", time: "Yesterday, 11:20 PM", actor: "Marcus Reid (Manager)", action: "Signed in", entity: "Session · Windows laptop" },
  { id: "a6", time: "Yesterday, 9:44 PM", actor: "Elena Brooks (Owner)", action: "Revoked session", entity: "Staff · Tom Alvarez" },
  { id: "a7", time: "Yesterday, 3:15 PM", actor: "System", action: "Export job completed", entity: "Export · Customers CSV" },
];

/* ---------- Notifications ---------- */
interface Template { id: string; name: string; channel: "SMS" | "Email"; trigger: string; subject?: string; body: string }
const INITIAL_TEMPLATES: Template[] = [
  { id: "nt1", name: "Booking confirmed", channel: "SMS", trigger: "Reservation created", body: "Hi {{guest_name}}, your table for {{party_size}} at Ember & Oak is confirmed for {{date}} at {{time}}. Code {{code}}. Reply C to cancel." },
  { id: "nt2", name: "Table nearly ready", channel: "SMS", trigger: "Waitlist called", body: "Hi {{guest_name}}, your table at Ember & Oak is nearly ready — please head to the host stand. We will hold it for 10 minutes." },
  { id: "nt3", name: "Order ready for pickup", channel: "SMS", trigger: "Order marked Ready", body: "Hi {{guest_name}}, order {{code}} is ready at the counter. Show this text when you arrive." },
  { id: "nt4", name: "Private dining quote", channel: "Email", trigger: "Enquiry quoted", subject: "Your Ember & Oak private dining quote", body: "Hi {{guest_name}},\n\nThank you for thinking of us for {{date}}. Your quote for {{party_size}} guests in the {{room}} is {{total}}, including the room fee.\n\nReply to this email to hold the date — no payment needed yet." },
];
interface NotifLog { id: string; time: string; template: string; recipient: string; channel: "SMS" | "Email"; status: "Delivered" | "Queued" | "Failed" }
const NOTIF_LOGS: NotifLog[] = [
  { id: "nl1", time: "Today, 6:59 PM", template: "Booking confirmed", recipient: "Maya Rahman · (555) 010-2211", channel: "SMS", status: "Delivered" },
  { id: "nl2", time: "Today, 6:45 PM", template: "Order ready for pickup", recipient: "Alex Park · (555) 010-7780", channel: "SMS", status: "Delivered" },
  { id: "nl3", time: "Today, 6:12 PM", template: "Table nearly ready", recipient: "Priya Shah · (555) 010-5530", channel: "SMS", status: "Queued" },
  { id: "nl4", time: "Today, 2:03 PM", template: "Private dining quote", recipient: "tom@example.com", channel: "Email", status: "Delivered" },
  { id: "nl5", time: "Yesterday, 8:31 PM", template: "Booking confirmed", recipient: "Guest · (555) 010-0000", channel: "SMS", status: "Failed" },
];
const templateSchema = z.object({
  subject: z.string().trim().max(90, "Keep the subject under 90 characters so it is not cut off in inboxes."),
  body: z.string().trim().min(20, "Write the full message — at least 20 characters, e.g. “Hi {{guest_name}}, your table is ready.”"),
});

/* ---------- Media ---------- */
const MEDIA = [
  ...GALLERY.map((g) => ({ id: g.id, src: g.src, alt: g.alt, caption: g.caption, category: g.category })),
  { id: "chef", src: "/images/chef-portrait.webp", alt: "Head chef portrait by the hearth", caption: "Head chef", category: "Team" },
  { id: "salmon", src: "/images/dish-cedar-salmon.webp", alt: "Cedar salmon with herbs on a ceramic plate", caption: "Cedar salmon", category: "Food" },
  { id: "risotto", src: "/images/dish-mushroom-risotto.webp", alt: "Mushroom risotto on a grey plate", caption: "Mushroom risotto", category: "Food" },
  { id: "leeks", src: "/images/dish-charred-leeks.webp", alt: "Charred greens with lemon on a dark plate", caption: "Charred leeks", category: "Food" },
];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
type AllowedImageType = "image/webp" | "image/png" | "image/jpeg";
const ALLOWED_TYPES: Record<AllowedImageType, string> = {
  "image/webp": "WebP", "image/png": "PNG", "image/jpeg": "JPEG",
};

/* ---------- Promo codes ---------- */
interface Promo { id: string; code: string; percent: number; expires: string; uses: number; active: boolean }
const INITIAL_PROMOS: Promo[] = [
  { id: "pr1", code: "EMBER10", percent: 10, expires: "2027-01-31", uses: 42, active: true },
  { id: "pr2", code: "HEARTH15", percent: 15, expires: "2026-12-31", uses: 18, active: true },
  { id: "pr3", code: "FIRSTORDER", percent: 20, expires: "2026-11-30", uses: 96, active: false },
];
const promoSchema = z.object({
  code: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9]{3,20}$/, "Use 3–20 letters or numbers, no spaces or symbols, e.g. EMBER10."),
  percent: z.coerce.number({ message: "Enter the discount percent, e.g. 10 for 10% off." })
    .int("Percent must be a whole number.")
    .min(1, "Percent must be at least 1 — a 0% code discounts nothing.")
    .max(90, "Percent maxes out at 90 — anything higher needs the owner's sign-off offline."),
  expires: z.string().min(1, "Pick the date this code stops working.")
    .refine((v) => v >= todayISO(), "Expiry must be today or later — a code cannot be born expired."),
});

type TemplateForm = z.infer<typeof templateSchema>;
/** Form state: percent stays text until promoSchema coerces it. */
interface PromoForm { code: string; percent: string; expires: string }

/* ---------- Messages & consent ---------- */
interface ContactMessage { id: string; received: string; name: string; topic: string; excerpt: string; status: string }
const CONTACT_MESSAGES: ContactMessage[] = [
  { id: "cm1", received: "Today, 3:22 PM", name: "Ruth Adeyemi", topic: "Allergies", excerpt: "Can the risotto be made dairy-free for Friday?", status: "New" },
  { id: "cm2", received: "Today, 11:05 AM", name: "Sam Whitaker", topic: "Large party", excerpt: "Table for 10 next Saturday — do we split across T4+T5?", status: "Replied" },
  { id: "cm3", received: "Yesterday, 6:48 PM", name: "Lena Moreau", topic: "Lost property", excerpt: "Left a scarf at the Hearth Bar on Sunday evening.", status: "Replied" },
  { id: "cm4", received: "Yesterday, 9:14 AM", name: "Alex Park", topic: "Gift cards", excerpt: "Do you sell gift cards I can email to my sister?", status: "New" },
];
interface ConsentRecord { id: string; guest: string; channel: "SMS" | "Email"; status: "Granted" | "Withdrawn"; source: string; date: string }
const CONSENT_RECORDS: ConsentRecord[] = [
  { id: "cr1", guest: "Maya Rahman", channel: "SMS", status: "Granted", source: "Booking form", date: "2026-12-10" },
  { id: "cr2", guest: "Maya Rahman", channel: "Email", status: "Granted", source: "Newsletter signup", date: "2026-12-10" },
  { id: "cr3", guest: "Daniel Kim", channel: "Email", status: "Withdrawn", source: "Unsubscribe link", date: "2026-12-08" },
  { id: "cr4", guest: "Priya Shah", channel: "SMS", status: "Withdrawn", source: "Reply STOP", date: "2026-12-05" },
  { id: "cr5", guest: "Tom Hart", channel: "SMS", status: "Granted", source: "Private dining enquiry", date: "2026-11-29" },
];

/* ---------- Export jobs ---------- */
type ExportStatus = "Queued" | "Processing" | "Ready" | "Failed";
interface ExportJob { id: string; kind: string; requestedBy: string; requestedAt: string; rows: number; status: ExportStatus }
const EXPORT_KINDS = [
  "Customers", "Reservations", "Orders", "Menu", "Audit log", "Consent records",
] as const satisfies readonly ExportLabel[];
type ExportKind = (typeof EXPORT_KINDS)[number];
const isExportKind = (v: string): v is ExportKind =>
  EXPORT_KINDS.some((kind) => kind === v);
/** Backend job -> page row (Expired reads as Failed here, as before). */
const toExportJob = (j: ExportJobView): ExportJob => ({
  id: j.id, kind: j.kind, requestedBy: j.requestedBy,
  requestedAt: j.requestedAt, rows: j.rows,
  status: j.status === "Expired" ? "Failed" : j.status,
});
const INITIAL_EXPORTS: ExportJob[] = [
  { id: "ex1", kind: "Customers", requestedBy: "Elena Brooks", requestedAt: "Yesterday, 3:15 PM", rows: 128, status: "Ready" },
  { id: "ex2", kind: "Orders", requestedBy: "Marcus Reid", requestedAt: "Mon, 9:02 AM", rows: 342, status: "Ready" },
  { id: "ex3", kind: "Audit log", requestedBy: "Elena Brooks", requestedAt: "Sun, 10:40 PM", rows: 0, status: "Failed" },
];
const EXPORT_TONE: Record<ExportStatus, "success" | "warning" | "info" | "error"> = {
  Ready: "success", Queued: "warning", Processing: "info", Failed: "error",
};

const CONFIGURED = isBackendConfigured();

export default function AdminOperationsPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("areas");
  const [loading, setLoading] = useState(CONFIGURED);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [totals, setTotals] = useState({
    areas: 0, tables: 0, combinations: 0, suppliers: 0, audit: 0,
    templates: 0, notifLogs: 0, media: 0, promos: 0, messages: 0, exports: 0,
  });
  const [areas, setAreas] = useState(CONFIGURED ? [] : INITIAL_AREAS);
  const [combinations, setCombinations] = useState(CONFIGURED ? [] : INITIAL_COMBINATIONS);
  const [auditLog, setAuditLog] = useState(CONFIGURED ? [] : AUDIT_LOG);
  const [notifLogs, setNotifLogs] = useState(CONFIGURED ? [] : NOTIF_LOGS);
  const [media, setMedia] = useState(CONFIGURED ? [] : MEDIA);
  const [messages, setMessages] = useState(CONFIGURED ? [] : CONTACT_MESSAGES);
  const [consentRecords, setConsentRecords] = useState(CONFIGURED ? [] : CONSENT_RECORDS);
  const [flagCtx, setFlagCtx] = useState<{
    locationId: string | null; locationSettingsVersion: number | null;
    controlsSetting: Rec | null;
  }>({ locationId: null, locationSettingsVersion: null, controlsSetting: null });

  const [tables, setTables] = useState<DiningTable[]>(CONFIGURED ? [] : INITIAL_TABLES);
  const [tableForm, setTableForm] = useState<TableForm>({
    label: "", area: RESTAURANT.areas[0] ?? "Dining Room",
    capacity: "4", status: "Available",
  });
  const [tableErrors, setTableErrors] = useState<Record<string, string>>({});

  const [suppliers, setSuppliers] = useState<Supplier[]>(CONFIGURED ? [] : INITIAL_SUPPLIERS);
  const [supplierForm, setSupplierForm] = useState<SupplierForm>({
    name: "", category: "Produce", contact: "", email: "", phone: "", terms: "",
  });
  const [supplierErrors, setSupplierErrors] = useState<Record<string, string>>({});

  const [checks, setChecks] = useState<CheckItem[]>(CONFIGURED ? [] : INITIAL_CHECKS);
  const [checkForm, setCheckForm] = useState<CheckForm>({ label: "", list: "opening" });
  const [checkErrors, setCheckErrors] = useState<Record<string, string>>({});

  const [flags, setFlags] = useState<Flag[]>(INITIAL_FLAGS);
  const [templates, setTemplates] = useState<Template[]>(CONFIGURED ? [] : INITIAL_TEMPLATES);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [templateForm, setTemplateForm] = useState<TemplateForm>({ subject: "", body: "" });
  const [templateErrors, setTemplateErrors] = useState<Record<string, string>>({});

  const [upload, setUpload] = useState<{ name: string; sizeBytes: number; type: string; file?: File } | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [uploadAlt, setUploadAlt] = useState("");
  const [altError, setAltError] = useState("");

  const [promos, setPromos] = useState<Promo[]>(CONFIGURED ? [] : INITIAL_PROMOS);
  const [promoForm, setPromoForm] = useState<PromoForm>({ code: "", percent: "10", expires: todayISO(30) });
  const [promoErrors, setPromoErrors] = useState<Record<string, string>>({});

  const [exportsList, setExportsList] = useState<ExportJob[]>(CONFIGURED ? [] : INITIAL_EXPORTS);
  const [exportKind, setExportKind] = useState<ExportKind>("Customers");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  useEffect(() => {
    if (!CONFIGURED) return;
    let cancelled = false;
    loadOperations()
      .then((d) => {
        if (cancelled) return;
        setAreas(d.areas);
        setTables(d.tables);
        setCombinations(d.combinations);
        setSuppliers(d.suppliers);
        setChecks(d.checks);
        setAuditLog(d.audit);
        setTemplates(d.templates);
        setNotifLogs(d.notifLogs);
        setMedia(d.media);
        setPromos(d.promos);
        setMessages(d.messages);
        setConsentRecords([]);
        setExportsList(d.exports.map(toExportJob));
        setFlags((list) => list.map((f) => {
          const on = d.flags[f.id];
          return on === undefined ? f : { ...f, on };
        }));
        setFlagCtx({
          locationId: d.locationId,
          locationSettingsVersion: d.locationSettingsVersion,
          controlsSetting: d.controlsSetting,
        });
        if (d.areas.length) {
          setTableForm((v) => (d.areas.some((a) => a.name === v.area)
            ? v : { ...v, area: d.areas[0].name }));
        }
        setTotals(d.totals);
        setLoadErrors(d.errors);
      })
      .catch((e) => { if (!cancelled) setLoadErrors([errMessage(e)]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const pagerEnabled = CONFIGURED && !loading;
  const suppliersPager = useLoadMore({
    items: suppliers, total: totals.suppliers, enabled: pagerEnabled,
    fetchPage: fetchSuppliersPage, getId: (x) => x.id,
    onAppend: (items, total) => { setSuppliers(items); setTotals((t) => ({ ...t, suppliers: total })); },
  });
  const auditPager = useLoadMore({
    items: auditLog, total: totals.audit, enabled: pagerEnabled,
    fetchPage: fetchAuditPage, getId: (x) => x.id,
    onAppend: (items, total) => { setAuditLog(items); setTotals((t) => ({ ...t, audit: total })); },
  });
  const templatesPager = useLoadMore({
    items: templates, total: totals.templates, enabled: pagerEnabled,
    fetchPage: fetchTemplatesPage, getId: (x) => x.id,
    onAppend: (items, total) => { setTemplates(items); setTotals((t) => ({ ...t, templates: total })); },
  });
  const notifLogsPager = useLoadMore({
    items: notifLogs, total: totals.notifLogs, enabled: pagerEnabled,
    fetchPage: fetchNotifLogsPage, getId: (x) => x.id,
    onAppend: (items, total) => { setNotifLogs(items); setTotals((t) => ({ ...t, notifLogs: total })); },
  });
  const mediaPager = useLoadMore({
    items: media, total: totals.media, enabled: pagerEnabled,
    fetchPage: fetchMediaPage, getId: (x) => x.id,
    onAppend: (items, total) => { setMedia(items); setTotals((t) => ({ ...t, media: total })); },
  });
  const promosPager = useLoadMore({
    items: promos, total: totals.promos, enabled: pagerEnabled,
    fetchPage: fetchPromosPage, getId: (x) => x.id,
    onAppend: (items, total) => { setPromos(items); setTotals((t) => ({ ...t, promos: total })); },
  });
  const messagesPager = useLoadMore({
    items: messages, total: totals.messages, enabled: pagerEnabled,
    fetchPage: fetchMessagesPage, getId: (x) => x.id,
    onAppend: (items, total) => { setMessages(items); setTotals((t) => ({ ...t, messages: total })); },
  });
  const exportsPager = useLoadMore({
    items: exportsList, total: totals.exports, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchExportsPage(page);
      return {
        items: r.items.map(toExportJob),
        total: r.total,
      };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setExportsList(items); setTotals((t) => ({ ...t, exports: total })); },
  });

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "areas", label: "Areas & tables", count: tables.length },
    { id: "suppliers", label: "Suppliers", count: suppliers.length },
    { id: "checklist", label: "Checklist", count: checks.filter((c) => c.done).length },
    { id: "flags", label: "Feature flags", count: flags.filter((f) => f.on).length },
    { id: "audit", label: "Audit log", count: auditLog.length },
    { id: "notifications", label: "Notifications", count: templates.length },
    { id: "media", label: "Media library", count: media.length },
    { id: "promos", label: "Promo codes", count: promos.filter((p) => p.active).length },
    { id: "messages", label: "Messages & consent", count: messages.filter((m) => m.status === "New").length },
    { id: "exports", label: "Export jobs", count: exportsList.length },
  ];

  /* ----- handlers ----- */
  function addTable(e: React.FormEvent) {
    e.preventDefault();
    const parsed = tableSchema.safeParse(tableForm);
    const errors: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
    if (!errors.label && tables.some((t) => t.label.toLowerCase() === tableForm.label.trim().toLowerCase())) {
      errors.label = `Table ${tableForm.label.trim().toUpperCase()} already exists — pick a label hosts will not confuse.`;
    }
    setTableErrors(errors);
    if (!parsed.success || Object.keys(errors).length > 0) {
      focusFirstInvalid(Object.fromEntries(Object.entries(errors).map(([k, v]) => [`tbl-${k}`, v])),
        ["tbl-label", "tbl-area", "tbl-capacity", "tbl-status"]);
      return;
    }
    const label = parsed.data.label.toUpperCase();
    const finish = (table: DiningTable) => {
      setTables((t) => [...t, table]);
      setTableForm({ label: "", area: areas[0]?.name ?? RESTAURANT.areas[0], capacity: "4", status: "Available" });
      toast(`Table ${label} added to ${parsed.data.area} — seats ${parsed.data.capacity}, now bookable.`);
    };
    if (CONFIGURED) {
      const area = areas.find((a) => a.name === parsed.data.area);
      if (!area) { toast("That dining area has no backend record yet.", "error"); return; }
      createTable(area.id, label, parsed.data.capacity, parsed.data.status !== "Out of service")
        .then((created) => finish(mapTable(created, () => area.name)))
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish({ id: `t-${Date.now()}`, label, area: parsed.data.area, capacity: parsed.data.capacity, status: parsed.data.status });
  }

  function cycleTableStatus(table: DiningTable) {
    if (CONFIGURED) {
      // Backend tables carry isActive only — toggle in/out of service.
      const next: TableStatus = table.status === "Out of service" ? "Available" : "Out of service";
      setTableActive(table.id, next === "Available")
        .then(() => {
          setTables((t) => t.map((x) => (x.id === table.id ? { ...x, status: next } : x)));
          toast(`Table ${table.label} is now ${next.toLowerCase()}.`);
        })
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    const order: TableStatus[] = ["Available", "Occupied", "Reserved", "Available"];
    const next = table.status === "Out of service" ? "Available"
      : order[order.indexOf(table.status) + 1] ?? "Available";
    setTables((t) => t.map((x) => (x.id === table.id ? { ...x, status: next } : x)));
    toast(`Table ${table.label} is now ${next.toLowerCase()}.`);
  }

  function addSupplier(e: React.FormEvent) {
    e.preventDefault();
    const parsed = supplierSchema.safeParse(supplierForm);
    if (!parsed.success) {
      const errors = fieldErrors(parsed.error);
      setSupplierErrors(errors);
      focusFirstInvalid(Object.fromEntries(Object.entries(errors).map(([k, v]) => [`sup-${k}`, v])),
        ["sup-name", "sup-category", "sup-contact", "sup-email", "sup-phone", "sup-terms"]);
      return;
    }
    setSupplierErrors({});
    const finish = (supplier: Supplier) => {
      setSuppliers((s) => [...s, supplier]);
      setSupplierForm({ name: "", category: "Produce", contact: "", email: "", phone: "", terms: "" });
      toast(`${parsed.data.name} added under ${parsed.data.category} — terms: ${parsed.data.terms}.`);
    };
    if (CONFIGURED) {
      createSupplier(parsed.data.name, parsed.data.category, parsed.data.terms)
        .then((created) => finish(mapSupplier(created)))
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish({ id: `sup-${Date.now()}`, ...parsed.data });
  }

  function addCheckItem(e: React.FormEvent) {
    e.preventDefault();
    const parsed = checkItemSchema.safeParse(checkForm);
    if (!parsed.success) {
      const errors = fieldErrors(parsed.error);
      setCheckErrors(errors);
      focusFirstInvalid(Object.fromEntries(Object.entries(errors).map(([k, v]) => [`chk-${k}`, v])), ["chk-label", "chk-list"]);
      return;
    }
    setCheckErrors({});
    const finish = (item: CheckItem) => {
      setChecks((c) => [...c, item]);
      setCheckForm({ label: "", list: checkForm.list });
      toast(`Added to the ${parsed.data.list} checklist: “${parsed.data.label}”.`);
    };
    if (CONFIGURED) {
      createCheckItem(parsed.data.label, parsed.data.list)
        .then((created) => finish(mapCheck(created)))
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish({ id: `ck-${Date.now()}`, list: parsed.data.list, label: parsed.data.label, done: false });
  }

  function toggleFlag(flag: Flag, on: boolean) {
    if (CONFIGURED) {
      const flagState: Partial<Record<FeatureFlagId, boolean>> = {};
      for (const f of flags) flagState[f.id] = f.on;
      saveFlag(flag.id, on, { ...flagCtx, flags: flagState })
        .then((next) => {
          setFlagCtx((ctx) => ({ ...ctx, ...next }));
          setFlags((f) => f.map((x) => (x.id === flag.id ? { ...x, on } : x)));
          toast(`${flag.label} turned ${on ? "on" : "off"} — saved.`);
        })
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    setFlags((f) => f.map((x) => (x.id === flag.id ? { ...x, on } : x)));
    toast(`${flag.label} turned ${on ? "on" : "off"} — takes effect for guests immediately.`);
  }

  function toggleCheck(item: CheckItem, done: boolean) {
    if (CONFIGURED) {
      setCheckDone(item.id, done)
        .then(() => setChecks((c) => c.map((x) => (x.id === item.id ? { ...x, done } : x))))
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    setChecks((c) => c.map((x) => (x.id === item.id ? { ...x, done } : x)));
  }

  function resetChecklist(list: "opening" | "closing") {
    const doneItems = checks.filter((c) => c.list === list && c.done);
    const finish = () => {
      setChecks((c) => c.map((x) => (x.list === list ? { ...x, done: false } : x)));
      toast(`${list === "opening" ? "Opening" : "Closing"} checklist reset for the next service.`);
    };
    if (CONFIGURED) {
      Promise.all(doneItems.map((item) => setCheckDone(item.id, false)))
        .then(finish)
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish();
  }

  function togglePromo(promo: Promo) {
    const finish = () => {
      setPromos((list) => list.map((x) => (x.id === promo.id ? { ...x, active: !x.active } : x)));
      toast(promo.active ? `${promo.code} paused — guests can no longer redeem it.` : `${promo.code} is active again.`);
    };
    if (CONFIGURED) {
      setPromoActive(promo.id, !promo.active)
        .then(finish)
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish();
  }

  function openTemplate(t: Template) {
    setEditingTemplate(t);
    setTemplateForm({ subject: t.subject ?? "", body: t.body });
    setTemplateErrors({});
  }
  function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTemplate) return;
    const parsed = templateSchema.safeParse(templateForm);
    const errors: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
    if (editingTemplate.channel === "Email" && templateForm.subject.trim().length < 4) {
      errors.subject = "Give the email a subject of at least 4 characters — guests decide to open from the subject line.";
    }
    setTemplateErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(Object.fromEntries(Object.entries(errors).map(([k, v]) => [`tpl-${k}`, v])), ["tpl-subject", "tpl-body"]);
      return;
    }
    const finish = (updated: Template) => {
      setTemplates((ts) => ts.map((t) => (t.id === editingTemplate.id ? updated : t)));
      toast(`“${editingTemplate.name}” template saved — the next ${editingTemplate.channel} uses the new wording.`);
      setEditingTemplate(null);
    };
    if (CONFIGURED) {
      updateTemplate(
        editingTemplate.id,
        editingTemplate.channel === "Email" ? templateForm.subject.trim() : undefined,
        templateForm.body.trim(),
      )
        .then((updated) => finish(mapTemplate(updated)))
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish({ ...editingTemplate,
      subject: editingTemplate.channel === "Email" ? templateForm.subject.trim() : undefined,
      body: templateForm.body.trim() });
  }

  function onUploadChange(file: File | null) {
    setUpload(null);
    setUploadError("");
    if (!file) return;
    if (!lookup(ALLOWED_TYPES, file.type)) {
      setUploadError(`“${file.name}” is ${file.type || "an unknown type"} — upload a WebP, PNG or JPEG image instead.`);
      return;
    }
    if (file.size === 0) {
      setUploadError(`“${file.name}” looks empty — choose the image again.`);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError(`“${file.name}” is ${formatFileSize(file.size)} — the limit is 5 MB. Resize it to at most 2000px wide and try again.`);
      return;
    }
    setUpload({
      name: file.name,
      sizeBytes: file.size,
      type: lookup(ALLOWED_TYPES, file.type) ?? file.type, file,
    });
  }
  function submitUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!upload) {
      setUploadError("Choose an image first — WebP, PNG or JPEG, up to 5 MB.");
      document.getElementById("media-upload")?.focus();
      return;
    }
    if (uploadAlt.trim().length < 8) {
      setAltError("Describe the photo in at least 8 characters for screen readers, e.g. “Terrace tables at dusk”.");
      document.getElementById("media-alt")?.focus();
      return;
    }
    setAltError("");
    const clear = () => {
      setUpload(null);
      setUploadAlt("");
      const input = document.getElementById("media-upload");
      if (input instanceof HTMLInputElement) input.value = "";
    };
    if (CONFIGURED) {
      if (!upload.file) { setUploadError("Choose the image again — the file was not kept."); return; }
      uploadMedia(upload.file, uploadAlt)
        .then((created) => {
          setMedia((m) => [mapMedia(created), ...m]);
          toast(`“${upload.name}” uploaded to the media library.`);
          clear();
        })
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    toast(`Demo only — “${upload.name}” (${upload.type}, ${formatFileSize(upload.sizeBytes)}) passed validation but was not uploaded.`);
    clear();
  }

  function addPromo(e: React.FormEvent) {
    e.preventDefault();
    const parsed = promoSchema.safeParse(promoForm);
    const errors: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
    if (!errors.code && promos.some((p) => p.code === promoForm.code.trim().toUpperCase())) {
      errors.code = `${promoForm.code.trim().toUpperCase()} already exists — edit its expiry or pick a new code.`;
    }
    setPromoErrors(errors);
    if (!parsed.success || Object.keys(errors).length > 0) {
      focusFirstInvalid(Object.fromEntries(Object.entries(errors).map(([k, v]) => [`promo-${k}`, v])),
        ["promo-code", "promo-percent", "promo-expires"]);
      return;
    }
    const finish = (promo: Promo) => {
      setPromos((p) => [promo, ...p]);
      setPromoForm({ code: "", percent: "10", expires: todayISO(30) });
      toast(`${parsed.data.code} is live — ${formatPercent(parsed.data.percent, 0)} off until ${formatDate(parsed.data.expires)}.`);
    };
    if (CONFIGURED) {
      createPromo(parsed.data.code, parsed.data.percent, parsed.data.expires)
        .then((created) => finish(mapPromo(created)))
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    finish({ id: `pr-${Date.now()}`, code: parsed.data.code, percent: parsed.data.percent, expires: parsed.data.expires, uses: 0, active: true });
  }

  async function createExportJob() {
    if (CONFIGURED) {
      try {
        const job = await createExport(exportKind);
        setExportsList((x) => [toExportJob(job), ...x]);
        toast(`${job.kind} export ${job.status.toLowerCase()} — ${job.rows} rows.`);
      } catch (e) { toast(errMessage(e), "error"); }
      return;
    }
    const id = `ex-${Date.now()}`;
    setExportsList((x) => [{ id, kind: exportKind, requestedBy: "Elena Brooks", requestedAt: "Just now", rows: 0, status: "Queued" }, ...x]);
    toast(`${exportKind} export queued — you can keep working, it will flip to Ready here.`);
    timers.current.push(setTimeout(() => {
      setExportsList((x) => x.map((j) => (j.id === id ? { ...j, status: "Processing" } : j)));
    }, 1200));
    timers.current.push(setTimeout(() => {
      const rows = 40 + Math.floor(Math.random() * 300);
      setExportsList((x) => x.map((j) => (j.id === id ? { ...j, status: "Ready", rows } : j)));
      toast(`${exportKind} export is ready — ${rows} rows, download it from the list.`);
    }, 2800));
  }
  async function downloadExport(job: ExportJob) {
    if (CONFIGURED) {
      try {
        const { blob, filename } = await downloadExportFile(job.id);
        saveBlob(blob, filename);
        toast(`${job.kind} CSV downloaded (${job.rows} rows).`);
      } catch (e) { toast(errMessage(e), "error"); }
      return;
    }
    downloadCsv(`ember-oak-${job.kind.toLowerCase().replace(/\s+/g, "-")}_${todayISO()}.csv`, [
      ["Export", job.kind], ["Requested by", job.requestedBy], ["Rows", job.rows],
      ["Note", "Sample export — connect the backend export endpoint for live data."],
    ]);
    toast(`${job.kind} CSV downloaded (${job.rows} rows).`);
  }

  /* ----- table columns ----- */
  const supplierColumns = useMemo<ColumnDef<Supplier, unknown>[]>(() => [
    { id: "Supplier", accessorKey: "name", header: "Supplier", cell: ({ row }) => <span className="font-semibold">{row.original.name}</span> },
    { id: "Category", accessorKey: "category", header: "Category", cell: ({ row }) => <Badge tone="surface">{row.original.category}</Badge> },
    {
      id: "Contact", accessorKey: "contact", header: "Contact",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-medium">{row.original.contact}</p>
          <p className="break-all text-sm text-ink-muted">{row.original.email} · {formatPhone(row.original.phone)}</p>
        </div>
      ),
    },
    { id: "Terms", accessorKey: "terms", header: "Terms" },
  ], []);

  const auditColumns = useMemo<ColumnDef<AuditEntry, unknown>[]>(() => [
    { id: "Time", accessorKey: "time", header: "Time" },
    { id: "Actor", accessorKey: "actor", header: "Actor", cell: ({ row }) => <span className="font-medium">{row.original.actor}</span> },
    { id: "Action", accessorKey: "action", header: "Action" },
    { id: "Entity", accessorKey: "entity", header: "Entity" },
  ], []);

  const notifLogColumns = useMemo<ColumnDef<NotifLog, unknown>[]>(() => [
    { id: "Time", accessorKey: "time", header: "Time" },
    { id: "Template", accessorKey: "template", header: "Template", cell: ({ row }) => <span className="font-medium">{row.original.template}</span> },
    { id: "Recipient", accessorKey: "recipient", header: "Recipient" },
    { id: "Channel", accessorKey: "channel", header: "Channel", cell: ({ row }) => <Badge tone="surface">{row.original.channel}</Badge> },
    {
      id: "Status", accessorKey: "status", header: "Status",
      cell: ({ row }) => (
        <Badge tone={row.original.status === "Delivered" ? "success" : row.original.status === "Failed" ? "error" : "warning"}>
          {row.original.status}
        </Badge>
      ),
    },
  ], []);

  const messageColumns = useMemo<ColumnDef<ContactMessage, unknown>[]>(() => [
    { id: "Received", accessorKey: "received", header: "Received" },
    { id: "From", accessorKey: "name", header: "From", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { id: "Topic", accessorKey: "topic", header: "Topic", cell: ({ row }) => <Badge tone="surface">{row.original.topic}</Badge> },
    { id: "Message", accessorKey: "excerpt", header: "Message" },
    { id: "Status", accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ], []);

  const consentColumns = useMemo<ColumnDef<ConsentRecord, unknown>[]>(() => [
    { id: "Guest", accessorKey: "guest", header: "Guest", cell: ({ row }) => <span className="font-medium">{row.original.guest}</span> },
    { id: "Channel", accessorKey: "channel", header: "Channel", cell: ({ row }) => <Badge tone="surface">{row.original.channel}</Badge> },
    {
      id: "Consent", accessorKey: "status", header: "Consent",
      cell: ({ row }) => <Badge tone={row.original.status === "Granted" ? "success" : "error"}>{row.original.status}</Badge>,
    },
    { id: "Source", accessorKey: "source", header: "Source" },
    { id: "Date", accessorKey: "date", header: "Date", cell: ({ row }) => formatDate(row.original.date) },
  ], []);

  const checkProgress = (list: "opening" | "closing") => {
    const items = checks.filter((c) => c.list === list);
    const done = items.filter((c) => c.done).length;
    return { items, done, pct: items.length ? Math.round((done / items.length) * 100) : 0 };
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead
        eyebrow="Operations"
        title="The house, in order"
        line="Tables, suppliers, checklists, switches and records — everything behind the pass in one place."
        action={!CONFIGURED ? <SampleBadge /> : undefined}
      />
      {loading && <p role="status" className="text-sm text-ink-muted">Loading operations data…</p>}
      {loadErrors.length > 0 && (
        <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Some operations data could not be loaded: {loadErrors.join(" · ")}
        </p>
      )}

      <FilterTabs tabs={tabs} value={tab} onChange={setTab} label="Operations sections" />

      {tab === "areas" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {areas.map((area) => {
              const inArea = tables.filter((t) => t.area === area.name);
              return (
                <StatCard key={area.id} label={area.name}
                  value={countLabel(inArea.reduce((s, t) => s + t.capacity, 0), "seat")}
                  note={`${countLabel(inArea.length, "table")} · ${inArea.filter((t) => t.status === "Available").length} available now`} />
              );
            })}
          </div>

          {areas.length === 0 && !loading && (
            <p className="text-ink-muted">No dining areas yet — create them in restaurant configuration.</p>
          )}
          {areas.map((area) => (
            <Panel key={area.id} title={area.name}
              action={<span className="text-sm text-ink-muted">{area.note}</span>}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {tables.filter((t) => t.area === area.name).map((t) => (
                  <div key={t.id} className="flex min-w-0 flex-col rounded-lg border border-line bg-surface/40 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display text-2xl font-semibold">{t.label}</p>
                      <Armchair className="mt-1 size-5 shrink-0 text-gold-text" aria-hidden />
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">Seats {t.capacity}</p>
                    <div className="mt-2"><Badge tone={TABLE_TONE[t.status]}>{t.status}</Badge></div>
                    {t.note && <p className="mt-2 text-sm text-ink-muted">{t.note}</p>}
                    <div className="mt-auto pt-3">
                      <Button size="sm" variant="secondary" className="w-full"
                        onClick={() => cycleTableStatus(t)}
                        aria-label={`Change status of table ${t.label}, currently ${t.status}`}>
                        {t.status === "Out of service" ? "Return to service" : "Change status"}
                      </Button>
                    </div>
                  </div>
                ))}
                {tables.filter((t) => t.area === area.name).length === 0 && (
                  <p className="col-span-full py-4 text-ink-muted">No tables in this area yet — add the first one below.</p>
                )}
              </div>
            </Panel>
          ))}

          <TruncationNote shown={areas.length} total={totals.areas}
            hint="only the first 100 dining areas are loaded here." />
          <TruncationNote shown={tables.length} total={totals.tables}
            hint="only the first 100 tables are loaded here." />
          <div className="grid gap-6 lg:grid-cols-5">
            <Panel title="Table combinations" className="lg:col-span-2">
              {combinations.length === 0 ? (
                <p className="text-ink-muted">No table combinations configured.</p>
              ) : (
                <ul className="space-y-3 text-[15px]">
                  {combinations.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2">
                      <Badge tone="gold">{c.name}</Badge>
                      <span>{c.note}</span>
                    </li>
                  ))}
                </ul>
              )}
              <TruncationNote shown={combinations.length} total={totals.combinations}
                hint="only the first 100 combinations are loaded here." />
              <p className="mt-4 text-sm text-ink-muted">
                Combined tables block both labels in reservations, so a party of 8 never double-books a party of 4.
                Parties above 8 go to private dining instead of squeezing the floor.
              </p>
            </Panel>

            <Panel title="Add a table" className="lg:col-span-3">
              <form onSubmit={addTable} noValidate className="grid gap-4 sm:grid-cols-2">
                <Field id="tbl-label" label="Table label" required error={tableErrors.label} hint="Short and shoutable, e.g. T7.">
                  <TextInput id="tbl-label" value={tableForm.label} error={tableErrors.label} placeholder="T7"
                    onChange={(e) => setTableForm((v) => ({ ...v, label: e.target.value }))} />
                </Field>
                <Field id="tbl-area" label="Dining area" required error={tableErrors.area}>
                  <SelectInput id="tbl-area" value={tableForm.area} error={tableErrors.area}
                    onChange={(e) => setTableForm((v) => ({ ...v, area: e.target.value }))}>
                    {areas.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                  </SelectInput>
                </Field>
                <Field id="tbl-capacity" label="Seats" required error={tableErrors.capacity}>
                  <TextInput id="tbl-capacity" type="number" inputMode="numeric" min={1} max={20}
                    value={tableForm.capacity} error={tableErrors.capacity}
                    onChange={(e) => setTableForm((v) => ({ ...v, capacity: e.target.value }))} />
                </Field>
                <Field id="tbl-status" label="Starting status" required error={tableErrors.status}>
                  <SelectInput id="tbl-status" value={tableForm.status} error={tableErrors.status}
                    onChange={(e) => {
                      const status = e.target.value;
                      if (isTableStatus(status)) {
                        setTableForm((v) => ({ ...v, status }));
                      }
                    }}>
                    {TABLE_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </SelectInput>
                </Field>
                <div className="sm:col-span-2">
                  <Button type="submit"><Plus className="size-4" aria-hidden /> Add table</Button>
                </div>
              </form>
            </Panel>
          </div>
        </div>
      )}

      {tab === "suppliers" && (
        <div className="space-y-6">
          <Panel title="Suppliers">
            <DataTable data={suppliers} columns={supplierColumns}
              searchLabel="Search suppliers by name, category or contact" searchPlaceholder="Search suppliers…" getRowId={(s) => s.id} />
            <LoadMore shown={suppliers.length} total={totals.suppliers}
              label="suppliers" pager={suppliersPager} />
          </Panel>
          <Panel title="Add a supplier">
            <form onSubmit={addSupplier} noValidate className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field id="sup-name" label="Business name" required error={supplierErrors.name}>
                <TextInput id="sup-name" autoComplete="organization" value={supplierForm.name} error={supplierErrors.name} placeholder="Hearthside Farms"
                  onChange={(e) => setSupplierForm((v) => ({ ...v, name: e.target.value }))} />
              </Field>
              <Field id="sup-category" label="Category" required error={supplierErrors.category}>
                <SelectInput id="sup-category" value={supplierForm.category} error={supplierErrors.category}
                  onChange={(e) => {
                      const category = SUPPLIER_CATEGORIES.find(
                        (c) => c === e.target.value);
                      if (category) setSupplierForm((v) => ({ ...v, category }));
                    }}>
                  {SUPPLIER_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </SelectInput>
              </Field>
              <Field id="sup-contact" label="Contact person" required error={supplierErrors.contact}>
                <TextInput id="sup-contact" autoComplete="off" value={supplierForm.contact} error={supplierErrors.contact}
                  onChange={(e) => setSupplierForm((v) => ({ ...v, contact: e.target.value }))} />
              </Field>
              <Field id="sup-email" label="Orders email" required error={supplierErrors.email}>
                <TextInput id="sup-email" type="email" autoComplete="off" value={supplierForm.email} error={supplierErrors.email}
                  placeholder="orders@supplier.example"
                  onChange={(e) => setSupplierForm((v) => ({ ...v, email: e.target.value }))} />
              </Field>
              <Field id="sup-phone" label="Phone" required error={supplierErrors.phone}>
                <TextInput id="sup-phone" type="tel" autoComplete="off" value={supplierForm.phone} error={supplierErrors.phone}
                  placeholder="+1 555 010 4410"
                  onChange={(e) => setSupplierForm((v) => ({ ...v, phone: e.target.value }))} />
              </Field>
              <Field id="sup-terms" label="Terms" required error={supplierErrors.terms} hint="Payment + delivery days.">
                <TextInput id="sup-terms" value={supplierForm.terms} error={supplierErrors.terms}
                  placeholder="Net 14 · Tue/Fri delivery"
                  onChange={(e) => setSupplierForm((v) => ({ ...v, terms: e.target.value }))} />
              </Field>
              <div className="sm:col-span-2 lg:col-span-3">
                <Button type="submit"><Truck className="size-4" aria-hidden /> Add supplier</Button>
              </div>
            </form>
          </Panel>
        </div>
      )}

      {tab === "checklist" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {(["opening", "closing"] as const).map((list) => {
              const { items, done, pct } = checkProgress(list);
              return (
                <Panel key={list} title={list === "opening" ? "Opening checklist" : "Closing checklist"}
                  action={
                    <Button size="sm" variant="secondary"
                      onClick={() => resetChecklist(list)}>
                      <RotateCcw className="size-4" aria-hidden /> Reset
                    </Button>
                  }>
                  <div className="mb-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium">{done} of {items.length} done</span>
                      <span className="font-semibold">{pct}%</span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line/50" role="progressbar"
                      aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
                      aria-label={`${list} checklist progress: ${done} of ${items.length} done`}>
                      <div className={cn("h-full rounded-full transition-all", pct === 100 ? "bg-success" : "bg-primary")}
                        style={{ width: `${pct}%` }} />
                    </div>
                    {pct === 100 && (
                      <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-success">
                        <CheckCircle2 className="size-4" aria-hidden /> All done — {list === "opening" ? "ready for service" : "house is closed up"}.
                      </p>
                    )}
                  </div>
                  {items.length === 0 ? (
                    <EmptyState icon={<ClipboardCheck className="size-8" aria-hidden />}
                      title="Nothing on this list" line="Add the first task below and it will show up here every service." />
                  ) : (
                    <ul className="divide-y divide-line/70">
                      {items.map((item) => (
                        <li key={item.id}>
                          <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                            <input type="checkbox" checked={item.done} className="size-5 shrink-0 accent-[var(--color-primary)]"
                              onChange={(e) => toggleCheck(item, e.target.checked)} />
                            <span className={cn("min-w-0", item.done && "text-ink-muted line-through")}>{item.label}</span>
                            {item.done && <Badge tone="success" className="ml-auto shrink-0">Done</Badge>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              );
            })}
          </div>
          <Panel title="Add a checklist item">
            <form onSubmit={addCheckItem} noValidate className="grid gap-4 sm:grid-cols-[1fr_220px_auto] sm:items-end">
              <Field id="chk-label" label="Task" required error={checkErrors.label}>
                <TextInput id="chk-label" value={checkForm.label} error={checkErrors.label}
                  placeholder="Polish terrace glassware"
                  onChange={(e) => setCheckForm((v) => ({ ...v, label: e.target.value }))} />
              </Field>
              <Field id="chk-list" label="List" required error={checkErrors.list}>
                <SelectInput id="chk-list" value={checkForm.list} error={checkErrors.list}
                  onChange={(e) => {
                      const list = e.target.value;
                      if (list === "opening" || list === "closing") {
                        setCheckForm((v) => ({ ...v, list }));
                      }
                    }}>
                  <option value="opening">Opening</option>
                  <option value="closing">Closing</option>
                </SelectInput>
              </Field>
              <Button type="submit"><Plus className="size-4" aria-hidden /> Add item</Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === "flags" && (
        <Panel title="Feature flags">
          <p className="mb-2 text-ink-muted">
            Switches for guest-facing features. Turning one off hides it from guests straight away —
            existing bookings, orders and balances are never deleted.
          </p>
          <div className="divide-y divide-line/70">
            {flags.map((flag) => (
              <Toggle key={flag.id} label={flag.label} note={flag.note} checked={flag.on}
                onChange={(on) => toggleFlag(flag, on)} />
            ))}
          </div>
          <p className="mt-4 text-sm text-ink-muted">
            {flags.filter((f) => f.on).length} of {flags.length} features on.
            {CONFIGURED ? "Online ordering saves to location settings; other switches save to dashboard controls." : "Gift cards are off in this sample — turning them on adds the gift-card page and checkout redemption."}
          </p>
        </Panel>
      )}

      {tab === "audit" && (
        <Panel title="Audit log">
          <p className="mb-4 text-ink-muted">
            Every staff action that changes money, menus or access is recorded here and cannot be edited —
            only exported (see Export jobs).
          </p>
          <DataTable data={auditLog} columns={auditColumns}
            searchLabel="Search audit log by actor, action or entity" searchPlaceholder="Search audit log…" getRowId={(a) => a.id} />
          <LoadMore shown={auditLog.length} total={totals.audit}
              label="audit entries" pager={auditPager} />
        </Panel>
      )}

      {tab === "notifications" && (
        <div className="space-y-6">
          <Panel title="Message templates">
            <p className="mb-4 text-ink-muted">
              Wording for the texts and emails guests receive. Variables like{" "}
              <code className="rounded bg-surface px-1.5 py-0.5 text-sm">{"{{guest_name}}"}</code> are filled in per guest.
              Marketing messages only go to guests with matching consent.
            </p>
            <ul className="grid gap-4 lg:grid-cols-2">
              {templates.map((t) => (
                <li key={t.id} className="min-w-0 rounded-lg border border-line bg-surface/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-lg font-semibold">{t.name}</p>
                    <span className="flex gap-1.5">
                      <Badge tone={t.channel === "SMS" ? "info" : "gold"}>{t.channel}</Badge>
                      <Badge tone="surface">{t.trigger}</Badge>
                    </span>
                  </div>
                  {t.subject && <p className="mt-2 text-sm"><strong>Subject:</strong> {t.subject}</p>}
                  <p className="mt-2 whitespace-pre-line text-sm text-ink-muted">{t.body}</p>
                  <Button size="sm" variant="secondary" className="mt-3" onClick={() => openTemplate(t)}>
                    <Pencil className="size-4" aria-hidden /> Edit template
                  </Button>
                </li>
              ))}
            </ul>
            <LoadMore shown={templates.length} total={totals.templates}
              label="templates" pager={templatesPager} />
          </Panel>
          <Panel title="Recent sends">
            <DataTable data={notifLogs} columns={notifLogColumns}
              searchLabel="Search sends by template, recipient or status" searchPlaceholder="Search sends…" getRowId={(n) => n.id} />
            <LoadMore shown={notifLogs.length} total={totals.notifLogs}
              label="sends" pager={notifLogsPager} />
            <p className="mt-3 text-sm text-ink-muted">
              A failed send usually means a wrong number — check the guest record before resending.
            </p>
          </Panel>
        </div>
      )}

      {tab === "media" && (
        <div className="space-y-6">
          <Panel title="Media library">
            {media.length === 0 && !loading && (
              <p className="mb-4 text-ink-muted">No media uploaded yet — add the first image below.</p>
            )}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {media.map((m) => (
                <figure key={m.id} className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface/40">
                  <div className="relative aspect-[4/3]">
                    <Image src={m.src} alt={m.alt} fill sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      className="object-cover" />
                  </div>
                  <figcaption className="space-y-1 p-3">
                    <p className="flex flex-wrap items-center justify-between gap-2 font-medium">
                      {m.caption}<Badge tone="surface">{m.category}</Badge>
                    </p>
                    <p className="break-all text-[12.5px] text-ink-muted">{m.src}</p>
                    <p className="text-[12.5px] text-ink-muted">Alt: “{m.alt}”</p>
                  </figcaption>
                </figure>
              ))}
            </div>
            <LoadMore shown={media.length} total={totals.media}
              label="media items" pager={mediaPager} />
          </Panel>
          <Panel title="Upload an image">
            <form onSubmit={submitUpload} noValidate className="grid gap-4 sm:grid-cols-2">
              <Field id="media-upload" label="Image file" required error={uploadError}
                hint="WebP, PNG or JPEG · up to 5 MB · at least 1200px wide for hero use.">
                <TextInput id="media-upload" type="file" accept="image/webp,image/png,image/jpeg"
                  error={uploadError} className="file:mr-3 file:min-h-11 file:rounded-full file:border file:border-line file:bg-surface file:px-4 file:font-semibold"
                  onChange={(e) => onUploadChange(e.target.files?.[0] ?? null)} />
              </Field>
              <Field id="media-alt" label="Alt text" required error={altError}
                hint="Read aloud by screen readers — describe the photo, not the filename.">
                <TextInput id="media-alt" value={uploadAlt} error={altError} placeholder="Terrace tables at dusk"
                  onChange={(e) => setUploadAlt(e.target.value)} />
              </Field>
              {upload && (
                <p className="flex items-center gap-2 text-sm font-medium text-success sm:col-span-2" role="status">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                  {upload.name} · {upload.type} · {formatFileSize(upload.sizeBytes)} — passes validation.
                </p>
              )}
              <div className="sm:col-span-2">
                <Button type="submit"><ImagePlus className="size-4" aria-hidden /> Validate &amp; add</Button>
                {!CONFIGURED && <p className="mt-2 text-sm text-ink-muted">Demo only — the file is checked in your browser and never uploaded.</p>}
              </div>
            </form>
          </Panel>
        </div>
      )}

      {tab === "promos" && (
        <div className="grid gap-6 lg:grid-cols-5">
          <Panel title="Promo codes" className="lg:col-span-3">
            {promos.length === 0 && !loading && (
              <p className="py-3 text-ink-muted">No promo codes yet — create the first one.</p>
            )}
            <ul className="divide-y divide-line/70">
              {promos.map((p) => {
                const expired = p.expires < todayISO();
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-lg font-semibold tracking-wide">{p.code}</span>
                        <Badge tone="gold">{formatPercent(p.percent)} off</Badge>
                        <Badge tone={!p.active ? "surface" : expired ? "error" : "success"}>
                          {!p.active ? "Paused" : expired ? "Expired" : "Active"}
                        </Badge>
                      </p>
                      <p className="text-sm text-ink-muted">
                        Until {formatDate(p.expires)} · used {p.uses} time{p.uses === 1 ? "" : "s"}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => togglePromo(p)}>
                      {p.active ? "Pause" : "Reactivate"}
                    </Button>
                  </li>
                );
              })}
            </ul>
            <LoadMore shown={promos.length} total={totals.promos}
              label="promo codes" pager={promosPager} />
            <p className="mt-3 text-sm text-ink-muted">
              Codes apply to direct orders only — marketplace orders keep marketplace pricing.
            </p>
          </Panel>
          <Panel title="Create a promo code" className="lg:col-span-2">
            <form onSubmit={addPromo} noValidate className="space-y-4">
              <Field id="promo-code" label="Code" required error={promoErrors.code} hint="Letters and numbers, e.g. EMBER10.">
                <TextInput id="promo-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={promoForm.code} error={promoErrors.code} placeholder="EMBER10"
                  onChange={(e) => setPromoForm((v) => ({ ...v, code: e.target.value.toUpperCase() }))} />
              </Field>
              <Field id="promo-percent" label="Percent off" required error={promoErrors.percent}>
                <TextInput id="promo-percent" type="number" inputMode="numeric" min={1} max={90}
                  value={promoForm.percent} error={promoErrors.percent}
                  onChange={(e) => setPromoForm((v) => ({ ...v, percent: e.target.value }))} />
              </Field>
              <Field id="promo-expires" label="Expires" required error={promoErrors.expires}>
                <TextInput id="promo-expires" type="date" min={todayISO()}
                  value={promoForm.expires} error={promoErrors.expires}
                  onChange={(e) => setPromoForm((v) => ({ ...v, expires: e.target.value }))} />
              </Field>
              <Button type="submit"><TicketPercent className="size-4" aria-hidden /> Create code</Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === "messages" && (
        <div className="space-y-6">
          <Panel title="Contact messages">
            <DataTable data={messages} columns={messageColumns}
              searchLabel="Search messages by name, topic or text" searchPlaceholder="Search messages…" getRowId={(m) => m.id} />
            <LoadMore shown={messages.length} total={totals.messages}
              label="messages" pager={messagesPager} />
            <p className="mt-3 flex items-start gap-2 text-sm text-ink-muted">
              <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
              Replies go from the restaurant inbox — guests never see a personal staff email.
            </p>
          </Panel>
          <Panel title="Consent records">
            <p className="mb-4 text-ink-muted">
              Proof of who agreed to marketing, and who withdrew. A withdrawn record blocks that channel
              immediately, even mid-campaign.
            </p>
            <DataTable data={consentRecords} columns={consentColumns}
              searchLabel="Search consent records by guest or channel" searchPlaceholder="Search consent records…" getRowId={(c) => c.id} />
          </Panel>
        </div>
      )}

      {tab === "exports" && (
        <div className="space-y-6">
          <Panel title="Create an export">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field id="export-kind" label="What to export" required
                hint="CSV you own outright — no marketplace lock-in, ever.">
                <SelectInput id="export-kind" value={exportKind}
                  onChange={(e) => {
                    const kind = e.target.value;
                    if (isExportKind(kind)) setExportKind(kind);
                  }}>
                  {EXPORT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </SelectInput>
              </Field>
              <Button onClick={createExportJob}><FileDown className="size-4" aria-hidden /> Queue export</Button>
            </div>
          </Panel>
          <Panel title="Export jobs">
            {exportsList.length === 0 ? (
              <EmptyState icon={<FileDown className="size-8" aria-hidden />}
                title="No exports yet" line="Queue your first export above — customers, orders, the lot." />
            ) : (
              <ul className="divide-y divide-line/70">
                {exportsList.map((job) => (
                  <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {job.kind} CSV
                        <Badge tone={EXPORT_TONE[job.status]}>{job.status}</Badge>
                      </p>
                      <p className="text-sm text-ink-muted">
                        Requested by {job.requestedBy} · {job.requestedAt}
                        {job.status === "Ready" && ` · ${job.rows} rows`}
                        {job.status === "Failed" && " · the job timed out — queue it again"}
                        {(job.status === "Queued" || job.status === "Processing") && " · preparing your file…"}
                      </p>
                    </div>
                    {job.status === "Ready" ? (
                      <Button size="sm" variant="secondary" onClick={() => downloadExport(job)}>
                        <Download className="size-4" aria-hidden /> Download
                      </Button>
                    ) : (
                      <span className="text-sm text-ink-muted">
                        <Cell label="Status">{job.status}</Cell>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <LoadMore shown={exportsList.length} total={totals.exports}
              label="export jobs" pager={exportsPager} />
          </Panel>
        </div>
      )}

      {editingTemplate && (
        <Modal title={`Edit “${editingTemplate.name}”`} onClose={() => setEditingTemplate(null)} wide>
          <form onSubmit={saveTemplate} noValidate className="space-y-4">
            <p className="flex flex-wrap gap-1.5">
              <Badge tone={editingTemplate.channel === "SMS" ? "info" : "gold"}>{editingTemplate.channel}</Badge>
              <Badge tone="surface">Trigger: {editingTemplate.trigger}</Badge>
            </p>
            {editingTemplate.channel === "Email" && (
              <Field id="tpl-subject" label="Subject" required error={templateErrors.subject}>
                <TextInput id="tpl-subject" value={templateForm.subject} error={templateErrors.subject}
                  onChange={(e) => setTemplateForm((v) => ({ ...v, subject: e.target.value }))} />
              </Field>
            )}
            <Field id="tpl-body" label="Message" required error={templateErrors.body}
              hint="Variables: {{guest_name}} {{party_size}} {{date}} {{time}} {{code}} {{room}} {{total}}.">
              <TextArea id="tpl-body" value={templateForm.body} error={templateErrors.body}
                onChange={(e) => setTemplateForm((v) => ({ ...v, body: e.target.value }))} />
            </Field>
            {editingTemplate.channel === "SMS" && (
              <p className="text-sm text-ink-muted">
                {templateForm.body.length} characters before variables are filled in
                {templateForm.body.length > 160 ? " — over one SMS segment, so it sends as two texts." : " — fits one SMS segment."}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Save template</Button>
              <Button type="button" variant="secondary" onClick={() => setEditingTemplate(null)}>Cancel</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
