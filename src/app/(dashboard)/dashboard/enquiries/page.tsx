"use client";
import { ChevronDown, Mail } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Cell, FilterTabs, Panel, StatCard, StatusBadge } from "@/features/admin/shared";
import {
  fetchEnquiries, quoteEnquiry, setEnquiryStatus,
  ENQUIRY_STATUS_RAW, type EnquiryRow, type EnquiryStatusLabel,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";
import { countLabel, formatDate, money, moneyExact, round2 } from "@/lib/format";
import { SUITES } from "@/lib/sample/suites";
import { cn } from "@/lib/utils";
import { lookup } from "@/features/operations/api";

const PIPELINE = ["New", "Contacted", "Quoted", "Booked", "Lost"] as const satisfies
  readonly EnquiryStatusLabel[];
type PipelineStatus = (typeof PIPELINE)[number];
type Filter = "All" | PipelineStatus;
const isPipelineStatus = (v: string): v is PipelineStatus =>
  PIPELINE.some((status) => status === v);
const ROOM_FEES = { "Private Dining": 100, Catering: 0, Events: 150 } as const;
/** Quote form state per enquiry (amounts stay text until sent). */
interface QuoteForm { perPerson: string; roomFee: string }

export default function AdminEnquiriesPage() {
  const { toast } = useToast();
  const enquiries = useAdminResource(fetchEnquiries);
  const [filter, setFilter] = useState<Filter>("All");
  const [open, setOpen] = useState<string | null>(null);
  const [quote, setQuote] = useState<Record<string, QuoteForm>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const rows = useMemo(() => enquiries.data?.items ?? [], [enquiries.data]);
  const enquiriesPager = useLoadMore({
    items: rows, total: enquiries.data?.meta.total ?? rows.length,
    enabled: !enquiries.isSample && enquiries.data !== null,
    fetchPage: async (page) => {
      const r = await fetchEnquiries(page);
      return { items: r.data.items, total: r.data.meta.total };
    },
    getId: (r) => r.backendId,
    onAppend: (items, total, page) => enquiries.setData((list) => ({
      ...list, items, meta: { ...list.meta, total, page },
    })),
  });
  const overdue = rows.filter((r) => r.isOverdue);
  const shown = filter === "All" ? rows : rows.filter((r) => r.status === filter);
  const counts = useMemo(() => {
    const facet = enquiries.data?.statusCounts ?? {};
    const countFor = (label: PipelineStatus): number =>
      facet[ENQUIRY_STATUS_RAW[label]]
      ?? rows.filter((r) => r.status === label).length;
    const c: Record<Filter, number> = {
      All: enquiries.data?.meta.total ?? rows.length,
      New: countFor("New"), Contacted: countFor("Contacted"),
      Quoted: countFor("Quoted"), Booked: countFor("Booked"),
      Lost: countFor("Lost"),
    };
    return c;
  }, [enquiries.data, rows]);

  function replace(row: EnquiryRow): void {
    enquiries.setData((list) => ({
      ...list,
      items: list.items.map((x) => (x.backendId === row.backendId ? row : x)),
    }));
  }

  async function setStatus(r: EnquiryRow, status: PipelineStatus): Promise<void> {
    if (busy || status === r.status) return;
    setBusy(r.backendId);
    try {
      const res = await setEnquiryStatus(r, status, {
        ...r, status, rawStatus: ENQUIRY_STATUS_RAW[status],
        isOverdue: status === "New" ? r.isOverdue : false,
      });
      replace(res.data);
      toast(`${r.id} (${r.guestName}) → ${res.data.status}.${res.data.status === "Booked" ? ` Deposit of ${moneyExact(res.data.depositDue)} requested.` : ""}`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  function quoteFor(r: EnquiryRow): {
    q: QuoteForm; per: number; fee: number; total: number; deposit: number;
  } {
    const roomFee = lookup(ROOM_FEES, r.type) ?? 0;
    const q = quote[r.backendId] ?? {
      perPerson: r.guests
        ? String(Math.round((r.quoteTotal - roomFee) / r.guests) || 65) : "65",
      roomFee: String(roomFee),
    };
    const per = Number(q.perPerson) || 0, fee = Number(q.roomFee) || 0;
    const total = round2(r.guests * per + fee);
    return { q, per, fee, total, deposit: round2(total * 0.25) };
  }

  async function sendQuote(r: EnquiryRow, bookAfter: boolean): Promise<void> {
    if (busy) return;
    const { per, fee, total, deposit } = quoteFor(r);
    setBusy(r.backendId);
    try {
      const quoted = await quoteEnquiry(r, { guests: r.guests, perPerson: per, roomFee: fee }, {
        ...r, quoteTotal: total, depositDue: deposit,
        status: r.status === "Booked" ? r.status : "Quoted", rawStatus: "QUOTED",
        isOverdue: false,
      });
      replace(quoted.data);
      if (!bookAfter) {
        toast(`Quote sent to ${r.guestName}: ${moneyExact(quoted.data.quoteTotal)} total, ${moneyExact(quoted.data.depositDue)} deposit to book.`);
        return;
      }
      const booked = await setEnquiryStatus(quoted.data, "Booked", {
        ...quoted.data, status: "Booked", rawStatus: "BOOKED",
      });
      replace(booked.data);
      toast(`${r.id} booked. Deposit link for ${moneyExact(booked.data.depositDue)} sent to ${r.email}.`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Enquiries" title="Private dining, catering & events"
        line="Reply inside 4 hours — enquiries past the SLA are flagged until contacted." />
      <SampleRow show={enquiries.isSample} />

      {enquiries.data === null && enquiries.error ? (
        <AdminError message={enquiries.error} onRetry={enquiries.reload} />
      ) : enquiries.data === null ? (
        <AdminSkeleton rows={6} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Open enquiries" value={String(rows.filter((r) => !["Booked", "Lost"].includes(r.status)).length)} note="New + Contacted + Quoted" />
            <StatCard label="Past 4h SLA" value={String(overdue.length)} note={overdue.map((r) => r.id).join(", ") || "All replied in time"} tone={overdue.length ? "warn" : "good"} />
            <StatCard label="Quoted pipeline" value={money(rows.filter((r) => r.status === "Quoted").reduce((s, r) => s + r.quoteTotal, 0))} note="Awaiting guest decision" />
            <StatCard label="Booked value" value={money(rows.filter((r) => r.status === "Booked").reduce((s, r) => s + r.quoteTotal, 0))} note="Deposits at 25%" tone="good" />
          </div>

          <FilterTabs label="Filter enquiries by status" value={filter} onChange={setFilter}
            tabs={[{ id: "All" as const, label: "All", count: counts.All },
              ...PIPELINE.map((id) => ({ id, label: id, count: counts[id] }))]} />

          <Panel title={`${filter} enquiries (${shown.length})`}>
            {shown.length === 0 ? (
              <EmptyState icon={<Mail className="size-8" aria-hidden />}
                title={filter === "All" ? "No enquiries yet" : `No ${filter.toLowerCase()} enquiries`}
                line="Private dining, catering and event enquiries from the guest site land here with a 4-hour reply clock."
                action={filter !== "All"
                  ? <Button size="sm" variant="secondary" onClick={() => setFilter("All")}>Show all enquiries</Button>
                  : undefined} />
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((r) => {
                  const waitingHours = Math.max(0, Math.floor((Number.isFinite(r.elapsedMinutes) ? r.elapsedMinutes : 0) / 60));
                  const { q, per, fee, total, deposit } = quoteFor(r);
                  const isOpen = open === r.backendId;
                  return (
                    <li key={r.backendId} className="space-y-3 py-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-display text-xl font-semibold">{r.type} · {r.guestName} · {countLabel(r.guests, "guest")}</p>
                          <p className="break-words text-sm text-ink-muted">{r.id} · {r.email} · event {r.eventDate ? formatDate(r.eventDate) : "date TBC"} · budget {r.budgetRange} · received {r.receivedAt}{r.assignedTo ? ` · assigned to ${r.assignedTo}` : ""}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {r.isOverdue && <Badge tone="error">Overdue — {waitingHours}h, past {r.slaHours}h SLA</Badge>}
                          <StatusBadge status={r.status} />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Cell label="Quote total">{r.quoteTotal ? moneyExact(r.quoteTotal) : "Not quoted yet"}</Cell>
                        <Cell label="Deposit (25%)">{r.depositDue ? moneyExact(r.depositDue) : "—"}</Cell>
                        <Cell label="Event date">{r.eventDate ? formatDate(r.eventDate) : "TBC"}</Cell>
                        <Cell label="Guests">{r.guests}</Cell>
                      </div>

                      <div className="flex flex-wrap items-end gap-3">
                        <div className="min-w-52">
                          <Field id={`status-${r.backendId}`} label="Pipeline status">
                            <SelectInput id={`status-${r.backendId}`} value={r.status} aria-disabled={busy !== null || undefined}
                              aria-busy={busy !== null || undefined}
                              className={busy !== null ? "cursor-not-allowed opacity-60" : undefined}
                              onChange={(e) => {
                                if (busy !== null) return;
                                const status = e.target.value;
                                if (isPipelineStatus(status)) {
                                  void setStatus(r, status);
                                }
                              }}>
                              {PIPELINE.map((s) => <option key={s}>{s}</option>)}
                            </SelectInput>
                          </Field>
                        </div>
                        <button aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.backendId)}
                          className="inline-flex min-h-11 items-center gap-1 font-semibold text-gold-text underline-offset-4 hover:underline">
                          {isOpen ? "Hide detail & quote builder" : "Detail & quote builder"}
                          <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden />
                        </button>
                      </div>

                      {isOpen && (
                        <div className="space-y-4 rounded-md bg-surface/70 p-4">
                          <p className="text-[15px]">“{r.message}”</p>
                          <p className="text-sm text-ink-muted">Rooms: {SUITES.map((s) => `${s.name} (seats ${s.seated}, room fee ${money(s.roomFee)}, min spend ${money(s.minimumSpend)})`).join(" · ")}</p>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field id={`per-${r.backendId}`} label="Per-person menu ($)" required>
                              <TextInput id={`per-${r.backendId}`} type="number" inputMode="decimal" step="0.01" min={0} value={q.perPerson}
                                onChange={(e) => setQuote({ ...quote, [r.backendId]: { ...q, perPerson: e.target.value } })} />
                            </Field>
                            <Field id={`fee-${r.backendId}`} label="Room fee ($)" required>
                              <TextInput id={`fee-${r.backendId}`} type="number" inputMode="decimal" step="0.01" min={0} value={q.roomFee}
                                onChange={(e) => setQuote({ ...quote, [r.backendId]: { ...q, roomFee: e.target.value } })} />
                            </Field>
                          </div>
                          <p className="rounded-md bg-background px-4 py-3 text-sm" aria-live="polite">
                            Quote maths: {countLabel(r.guests, "guest")} × {moneyExact(per)} + {moneyExact(fee)} room fee = <strong>{moneyExact(total)}</strong> ·
                            deposit to book (25%) = <strong>{moneyExact(deposit)}</strong> · balance on the night {moneyExact(round2(total - deposit))}.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" disabled={busy !== null} onClick={() => void sendQuote(r, false)}>
                              Send quote {moneyExact(total)}
                            </Button>
                            {r.status !== "Booked" && (
                              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void sendQuote(r, true)}>
                                Mark booked &amp; request deposit
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <LoadMore shown={rows.length} total={enquiries.data.meta.total}
              label="enquiries" pager={enquiriesPager} />
          </Panel>
        </>
      )}
    </div>
  );
}
