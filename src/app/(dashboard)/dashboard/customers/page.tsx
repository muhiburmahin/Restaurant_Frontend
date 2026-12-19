"use client";
import { ChevronDown, Download, Search, User } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Cell, FilterTabs, LoadBanner, Panel, StatCard, downloadCsv, tdCls, thCls } from "@/features/admin/shared";
import {
  anonymizeCustomer, deleteCustomer, exportCustomerData, fetchCustomerDetail, fetchCustomerSegments,
  fetchCustomers, patchCustomer, type AdminCustomer, type CustomerTimelineEntry,
} from "@/features/admin/api";
import { apiErrorMessage } from "@/lib/api/client";
import { countLabel, formatDate, formatNumber, formatPhone, formatPoints, money, moneyExact, todayISO } from "@/lib/format";
import { CUSTOMERS } from "@/lib/sample/customers";
import { cn } from "@/lib/utils";

type Segment = "all" | "regulars" | "private" | "sms" | "email" | "no-consent";
const inSegment = (c: AdminCustomer, s: Segment): boolean =>
  s === "all" ? true : s === "regulars" ? c.visits >= 5 : s === "private" ? c.tags.includes("Private dining")
  : s === "sms" ? c.consentSms : s === "email" ? c.consentEmail : !c.consentSms && !c.consentEmail;

const TIMELINE: Record<string, CustomerTimelineEntry[]> = {
  c1: [
    { date: "2026-12-10", label: "Order EO-ORD-4102 — Ember Steak + Potatoes, $70.06 · +57 pts" },
    { date: "2026-12-06", label: "Anniversary booking bonus · +120 pts" },
    { date: "2026-11-21", label: "Order EO-ORD-3901 — Burnt Honey Tart ×2, $30.49 · +28 pts" },
  ],
  c2: [{ date: "2026-12-08", label: "Chef's Counter, party of 2 · 5-star review left" },
       { date: "2026-11-15", label: "Direct delivery order, $86.40 · +68 pts" }],
  c3: [{ date: "2026-12-05", label: "Terrace, party of 4 · waitlist text on time (4-star review)" }],
  c4: [{ date: "2026-11-29", label: "Oak Room private dining, 14 guests, $980 · +490 pts" },
       { date: "2026-12-16", label: "Enquiry EO-PD-5646 quoted $1,680 for Jan 16" }],
};

const SAMPLE_CUSTOMERS: AdminCustomer[] = CUSTOMERS.map((c) => ({ ...c, status: "ACTIVE", segments: ["all"] }));

export default function AdminCustomersPage() {
  const { toast } = useToast();
  const [customers, setCustomers] = useState<AdminCustomer[]>(SAMPLE_CUSTOMERS);
  const [customersTotal, setCustomersTotal] = useState(SAMPLE_CUSTOMERS.length);
  const [timelines, setTimelines] = useState<Record<string, CustomerTimelineEntry[]>>(TIMELINE);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(true);
  const [segment, setSegment] = useState<Segment>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [confirming, setConfirming] = useState<{ id: string; action: "anonymize" | "delete" } | null>(null);
  const [reason, setReason] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const [list] = await Promise.all([fetchCustomers(SAMPLE_CUSTOMERS), fetchCustomerSegments()]);
      setCustomers(list.data); setCustomersTotal(list.total); setIsSample(list.isSample);
      if (!list.isSample) setTimelines({});
    } catch (e) { setLoadError(apiErrorMessage(e)); }
    finally { setLoading(false); }
  }, []);
  // Initial data load from the backend (external system sync).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const customersPager = useLoadMore({
    items: customers, total: customersTotal, enabled: !isSample && !loading,
    fetchPage: async (page) => {
      const r = await fetchCustomers([], undefined, page);
      return { items: r.data, total: r.total };
    },
    getId: (c) => c.id,
    onAppend: (items, total) => { setCustomers(items); setCustomersTotal(total); },
  });
  function toggleDetail(c: AdminCustomer): void {
    const next = open === c.id ? null : c.id;
    setOpen(next); setConfirming(null); setReason("");
    if (next && !timelines[c.id]) {
      void fetchCustomerDetail(c.id, TIMELINE[c.id] ?? [])
        .then((r) => setTimelines((t) => ({ ...t, [c.id]: r.data })))
        .catch((e) => toast(apiErrorMessage(e), "error"));
    }
  }

  const segments: { id: Segment; label: string }[] = [
    { id: "all", label: "All" }, { id: "regulars", label: "Regulars (5+ visits)" },
    { id: "private", label: "Private dining" }, { id: "sms", label: "SMS consent" },
    { id: "email", label: "Email consent" }, { id: "no-consent", label: "No marketing consent" },
  ];
  const shown = useMemo(() => customers.filter((c) => inSegment(c, segment) &&
    (c.name + c.email + c.phone + c.tags.join(" ")).toLowerCase().includes(query.trim().toLowerCase())), [customers, segment, query]);

  function exportCsv(): void {
    setExporting(true);
    {
      downloadCsv(`ember-oak-customers_${todayISO()}.csv`, [
        ["Name", "Phone", "Email", "Visits", "Lifetime spend", "Loyalty points", "Last visit", "SMS consent", "Email consent", "Tags"],
        ...shown.map((c) => [c.name, c.phone, c.email, c.visits, c.lifetimeSpend, c.loyaltyPoints, c.lastVisit,
          c.consentSms ? "Yes" : "No", c.consentEmail ? "Yes" : "No", c.tags.join("; ")]),
      ]);
      setExporting(false);
      toast(`Exported ${countLabel(shown.length, "customer")} — you own this data, no marketplace lock-in.`);
    }
  }

  const consent = (c: AdminCustomer) => (
    <span className="flex flex-wrap gap-1.5">
      <Badge tone={c.consentSms ? "success" : "surface"}>SMS {c.consentSms ? "On" : "Off"}</Badge>
      <Badge tone={c.consentEmail ? "success" : "surface"}>Email {c.consentEmail ? "On" : "Off"}</Badge>
    </span>
  );
  const detail = (c: AdminCustomer) => (
    <div className="space-y-3 rounded-md bg-surface/70 p-4">
      <p className="text-sm"><strong>Loyalty:</strong> {formatPoints(c.loyaltyPoints)} ({money(Math.floor(c.loyaltyPoints / 500) * 25)} redeemable, 500 pts = $25) ·
        <strong> Lifetime:</strong> {moneyExact(c.lifetimeSpend)} over {countLabel(c.visits, "visit")} ·
        <strong> Last visit:</strong> {c.lastVisit ? formatDate(c.lastVisit) : "—"}</p>
      <ol className="space-y-2 border-l-2 border-line pl-4">
        {(timelines[c.id] ?? []).map((t) => (
          <li key={t.date + t.label} className="text-sm"><span className="font-semibold">{formatDate(t.date)}</span> — {t.label}</li>
        ))}
      </ol>
      <p className="text-sm text-ink-muted">Offers only go to guests with matching consent — {c.name.split(" ")[0]} can receive {c.consentSms && c.consentEmail ? "SMS and email" : c.consentSms ? "SMS only" : c.consentEmail ? "email only" : "transactional messages only (no marketing)"}.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => {
          void patchCustomer(c.id, { consentSms: !c.consentSms }, c)
            .then((r) => { setCustomers((cs) => cs.map((x) => x.id === c.id ? r.data : x)); toast(`SMS consent ${r.data.consentSms ? "on" : "off"} for ${c.name}.`); })
            .catch((e) => toast(apiErrorMessage(e), "error"));
        }}>SMS consent {c.consentSms ? "off" : "on"}</Button>
        <Button size="sm" variant="secondary" onClick={() => {
          void patchCustomer(c.id, { consentEmail: !c.consentEmail }, c)
            .then((r) => { setCustomers((cs) => cs.map((x) => x.id === c.id ? r.data : x)); toast(`Email consent ${r.data.consentEmail ? "on" : "off"} for ${c.name}.`); })
            .catch((e) => toast(apiErrorMessage(e), "error"));
        }}>Email consent {c.consentEmail ? "off" : "on"}</Button>
        <Button size="sm" variant="secondary" onClick={() => {
          void exportCustomerData(c.id).then((r) => {
            if (r.isSample) { toast("Data export needs a configured backend — demo mode has no real guest data.", "error"); return; }
            const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url; a.download = `customer-${c.id}-data-export.json`;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast(`Full data export downloaded for ${c.name}.`);
          }).catch((e) => toast(apiErrorMessage(e), "error"));
        }}>Export their data</Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirming({ id: c.id, action: "anonymize" })}>Anonymize</Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirming({ id: c.id, action: "delete" })}>Delete</Button>
      </div>
      {confirming?.id === c.id && (
        <div className="space-y-2 rounded-md border border-error/50 bg-error/5 p-3">
          <p className="text-sm font-medium">
            {confirming.action === "anonymize" ? "Anonymize" : "Delete"} {c.name}? Identity is scrubbed and cannot be undone.
          </p>
          <label className="block text-sm font-semibold" htmlFor={`reason-${c.id}`}>Reason (recorded)</label>
          <TextInput id={`reason-${c.id}`} value={reason} placeholder="e.g. Guest asked us to erase their data"
            onChange={(e) => setReason(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => {
              if (!reason.trim()) { toast("Enter a reason first — it is recorded with the request.", "error"); return; }
              const fn = confirming.action === "anonymize" ? anonymizeCustomer : deleteCustomer;
              void fn(c.id, reason.trim()).then(() => {
                setCustomers((cs) => cs.filter((x) => x.id !== c.id));
                setConfirming(null); setOpen(null);
                toast(`${c.name} ${confirming.action === "anonymize" ? "anonymized" : "deleted"}.`);
              }).catch((e) => toast(apiErrorMessage(e), "error"));
            }}>Confirm {confirming.action}</Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Customers" title="Your guests, your data"
        line="Direct bookings and orders build this list — no marketplace owns it. Export anytime."
        action={<Button size="sm" onClick={exportCsv} loading={exporting}><Download className="size-4" aria-hidden /> Export CSV ({shown.length})</Button>} />
      <LoadBanner loading={loading} error={loadError} isSample={isSample} onRetry={() => void load()} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Customers" value={String(customers.length)} note={isSample ? "Sample book" : "Direct guests"} />
        <StatCard label="Regulars" value={String(customers.filter((c) => c.visits >= 5).length)} note="5+ visits" tone="good" />
        <StatCard label="Lifetime spend" value={money(customers.reduce((s, c) => s + c.lifetimeSpend, 0))} note={isSample ? "Across the sample book" : "Across the guest book"} />
        <StatCard label="Points outstanding" value={formatNumber(customers.reduce((s, c) => s + c.loyaltyPoints, 0))} note="500 pts = $25 liability" />
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
        <label htmlFor="customer-search" className="sr-only">Search customers</label>
        <TextInput id="customer-search" type="search" autoComplete="off" placeholder="Search name, email, phone, tag…" className="pl-11"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <FilterTabs label="Customer segments" value={segment} onChange={setSegment}
        tabs={segments.map((s) => ({ ...s, count: customers.filter((c) => inSegment(c, s.id)).length }))} />

      <Panel title={`Customers (${shown.length} shown)`}>
        {shown.length === 0 ? (
          <EmptyState icon={<User className="size-8" aria-hidden />} title="No customers match"
            line="Try a different segment or clear the search. New direct guests appear here automatically."
            action={<Button size="sm" variant="secondary" onClick={() => { setQuery(""); setSegment("all"); }}>Show everyone</Button>} />
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-md border border-line md:block">
              <table className="w-full border-collapse text-[15px]">
                <thead><tr className="border-b border-line">
                  <th scope="col" className={thCls}>Customer</th><th scope="col" className={thCls}>Visits</th><th scope="col" className={thCls}>Lifetime</th>
                  <th scope="col" className={thCls}>Points</th><th scope="col" className={thCls}>Last visit</th><th scope="col" className={thCls}>Consent</th><th scope="col" className={thCls}>Detail</th>
                </tr></thead>
                <tbody>
                  {shown.map((c) => (
                    <Fragment key={c.id}>
                      <tr className="border-b border-line/60">
                        <td className={tdCls}><strong className="break-words">{c.name}</strong>{c.tags.map((t) => <Badge key={t} tone="gold" className="ml-2">{t}</Badge>)}
                          <br /><span className="break-words text-sm text-ink-muted [overflow-wrap:anywhere]">{c.email} · {formatPhone(c.phone)}</span></td>
                        <td className={tdCls}>{c.visits}</td>
                        <td className={tdCls}>{moneyExact(c.lifetimeSpend)}</td>
                        <td className={tdCls}>{formatPoints(c.loyaltyPoints)}</td>
                        <td className={tdCls}>{c.lastVisit ? formatDate(c.lastVisit) : "—"}</td>
                        <td className={tdCls}>{consent(c)}</td>
                        <td className={tdCls}>
                          <button aria-expanded={open === c.id} onClick={() => toggleDetail(c)}
                            className="inline-flex min-h-11 items-center gap-1 font-semibold text-gold-text underline-offset-4 hover:underline">
                            {open === c.id ? "Hide" : "Timeline"} <ChevronDown className={cn("size-4 transition-transform", open === c.id && "rotate-180")} aria-hidden />
                          </button>
                        </td>
                      </tr>
                      {open === c.id && <tr key={`${c.id}-d`} className="border-b border-line/60"><td colSpan={7} className={tdCls}>{detail(c)}</td></tr>}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 md:hidden">
              {shown.map((c) => (
                <li key={c.id} className="space-y-3 rounded-md border border-line p-4">
                  <div>
                    <p className="font-display text-xl font-semibold">{c.name}</p>
                    <p className="break-words text-sm text-ink-muted">{c.email} · {formatPhone(c.phone)}</p>
                    {c.tags.length > 0 && <p className="mt-1.5 flex flex-wrap gap-1.5">{c.tags.map((t) => <Badge key={t} tone="gold">{t}</Badge>)}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Cell label="Visits">{c.visits}</Cell>
                    <Cell label="Lifetime spend">{moneyExact(c.lifetimeSpend)}</Cell>
                    <Cell label="Loyalty">{formatPoints(c.loyaltyPoints)}</Cell>
                    <Cell label="Last visit">{c.lastVisit ? formatDate(c.lastVisit) : "—"}</Cell>
                  </div>
                  <div><p className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Consent</p>{consent(c)}</div>
                  <button aria-expanded={open === c.id} onClick={() => toggleDetail(c)}
                    className="inline-flex min-h-11 items-center gap-1 font-semibold text-gold-text underline-offset-4 hover:underline">
                    {open === c.id ? "Hide timeline" : "Show timeline"} <ChevronDown className={cn("size-4 transition-transform", open === c.id && "rotate-180")} aria-hidden />
                  </button>
                  {open === c.id && detail(c)}
                </li>
              ))}
            </ul>
          </>
        )}
        <LoadMore shown={customers.length} total={customersTotal}
          label="customers" pager={customersPager} />
      </Panel>
    </div>
  );
}
