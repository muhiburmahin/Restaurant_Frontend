"use client";
import { Download, FileDown, Printer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Bars, Cell, FilterTabs, Panel, StatCard, downloadCsv, tdCls, thCls } from "@/features/admin/shared";
import { countLabel, formatDate, formatDateRange, formatDeltaPercent, formatPercent, moneyExact, round2, todayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { SAMPLE_START, computeReportData, type ReportData } from "@/features/reports/report-data";
import {
  errMessage, isBackendConfigured, rec, str,
} from "@/features/operations/api";
import type { ReportPreset } from "@/features/reports/api";
import { fetchReports, mapReportsToReportData } from "@/features/reports/api";
import { accessToken } from "@/lib/auth/session";

const CONFIGURED = isBackendConfigured();

type Preset = ReportPreset;

export default function ReportsPage() {
  const { toast } = useToast();
  const [preset, setPreset] = useState<Preset>("30");
  const [start, setStart] = useState(todayISO(-29));
  const [end, setEnd] = useState(todayISO());
  const [generating, setGenerating] = useState<"csv" | "pdf" | null>(null);
  const [liveData, setLiveData] = useState<ReportData | null>(null);
  const [liveEmpty, setLiveEmpty] = useState(false);
  const [settledKey, setSettledKey] = useState("");
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  const today = todayISO();
  const customStartError = preset === "custom" && !start
    ? "Choose a start date for the custom range." : undefined;
  const customError = preset === "custom" && !end
    ? "Choose an end date for the custom range."
    : preset === "custom" && start && end < start
      ? "End date is before the start date — pick an end date on or after the start date." : undefined;
  const clamped = preset === "custom" && end > today;
  const effectiveEnd = clamped ? today : end;
  const rawCustomDays = Math.round((Date.parse(effectiveEnd) - Date.parse(start)) / 86400000) + 1;
  const customDays = Number.isFinite(rawCustomDays) ? Math.max(0, rawCustomDays) : 0;
  const days = preset === "today" ? 1 : preset === "custom" ? customDays : Number(preset);
  const sampleEmpty = preset === "custom" && !customError && effectiveEnd < SAMPLE_START;

  // Shared with the server PDF route so screen, CSV and PDF always agree.
  const sampleData = useMemo(() => computeReportData(days), [days]);
  const data = CONFIGURED ? (liveData ?? mapReportsToReportData({ revenue: null, reservations: null, customers: null, giftCards: null, payments: null, previousRevenue: null }, days)) : sampleData;
  // Concrete range sent to the PDF route (server recomputes the figures).
  const effectiveStart = preset === "custom" ? start : todayISO(-(days - 1));
  const pdfEnd = preset === "custom" ? effectiveEnd : today;

  const requestKey = `${preset}|${effectiveStart}|${pdfEnd}`;
  const loading = CONFIGURED && !customError && !customStartError && settledKey !== requestKey;
  const empty = CONFIGURED ? liveEmpty && !loading && !customError : sampleEmpty;
  useEffect(() => {
    if (!CONFIGURED || customError || customStartError) return;
    let cancelled = false;
    fetchReports(preset, effectiveStart, pdfEnd, days)
      .then((r) => {
        if (cancelled) return;
        setLiveData(r.data);
        setLiveEmpty(r.empty);
        setLoadErrors(r.errors);
      })
      .catch((e) => { if (!cancelled) setLoadErrors([errMessage(e)]); })
      .finally(() => { if (!cancelled) setSettledKey(requestKey); });
    return () => { cancelled = true; };
  }, [preset, effectiveStart, pdfEnd, days, customError, customStartError, requestKey]);

  const rangeLabel = preset === "today" ? "Today" : preset === "custom" ? `${formatDateRange(start, effectiveEnd)} (${countLabel(days, "day")})` : `Last ${preset} days`;
  const exportDisabled = empty || !!customError || !!customStartError || generating !== null;
  const exportReason = customError || customStartError ? "Fix the date range to enable export."
    : empty ? "Nothing to export — this period has no orders." : undefined;

  function exportCsv(): void {
    setGenerating("csv");
    setTimeout(() => {
      downloadCsv(`ember-oak-reports_${today}.csv`, [
        [CONFIGURED ? "Ember & Oak reports" : "Ember & Oak reports (sample data)", rangeLabel],
        ["Metric", "Value"],
        ["Commission saved (0% marketplace commission)", data.saved],
        ["Commissionable base (excl. tax/tip/delivery/gift)", data.base],
        ["Assumed marketplace rate", formatPercent(RESTAURANT.commissionRate * 100)],
        ["Card fees", data.cardFees],
        ["Direct order GMV", data.gmv], ["Direct orders", data.orders],
        ["Total revenue", data.revenue], ["Covers", data.covers],
        ["No-show rate", data.noShowRate], ["Repeat guests", data.repeatGuests],
        ["Gift cards sold", data.giftSold], ["Gift cards redeemed", data.giftRedeemed],
        [], ["Channel", "Revenue"],
        ...data.channels.map((c) => [c.label, c.value]),
        [], ["Dish", "Orders", "Revenue", "Margin %"],
        ...data.topDishes.map((d) => [d.name, d.orders, d.revenue, d.margin]),
      ]);
      setGenerating(null);
      toast(`CSV downloaded: ember-oak-reports_${today}.csv`);
    }, 600);
  }
  async function exportPdf(): Promise<void> {
    setGenerating("pdf");
    try {
      const qs = new URLSearchParams({ start: effectiveStart, end: pdfEnd });
      const token = CONFIGURED ? accessToken() : null;
      const res = await fetch(`/api/reports/pdf?${qs.toString()}`, {
        credentials: "same-origin",
        headers: {
          Accept: "application/pdf",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        throw new Error(str(rec(body).error)
          || `PDF export failed (HTTP ${res.status}).`);
      }
      const blob = await res.blob();
      if (!blob.type.includes("pdf")) throw new Error("PDF export failed — server did not return a PDF.");
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `ember-oak-reports_${today}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(CONFIGURED ? `PDF downloaded: ${filename}` : `PDF downloaded: ${filename} (sample data)`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "PDF export failed — please try again.");
    } finally {
      setGenerating(null);
    }
  }
  function printView(): void {
    toast("Opening print view of this report.");
    window.print();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Reports" title="What direct ordering saves you"
        line={CONFIGURED
          ? "Every stat recalculates with the date range, with a compare-vs-previous-period delta."
          : "Every stat recalculates with the date range, with a compare-vs-previous-period delta. Sample data, deterministic demo maths."}
        action={!CONFIGURED ? <SampleBadge /> : undefined} />
      {loading && <p role="status" className="text-sm text-ink-muted">Loading report data…</p>}
      {loadErrors.length > 0 && (
        <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Some report data could not be loaded: {loadErrors.join(" · ")}
        </p>
      )}

      <Panel title="Date range">
        <FilterTabs label="Report date range" value={preset} onChange={setPreset} tabs={[
          { id: "today", label: "Today", count: 1 }, { id: "7", label: "Last 7 days", count: 7 },
          { id: "30", label: "Last 30 days", count: 30 }, { id: "90", label: "Last 90 days", count: 90 },
          { id: "custom", label: "Custom", count: customDays },
        ]} />
        {preset === "custom" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field id="report-start" label="Start date" required error={customStartError}>
              <TextInput id="report-start" type="date" max={today} value={start} error={customStartError} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field id="report-end" label="End date" required error={customError}>
              <TextInput id="report-end" type="date" min={start || undefined} value={end} error={customError} onChange={(e) => setEnd(e.target.value)} />
            </Field>
            {clamped && !customError && (
              <p role="status" className="rounded-md bg-warning/10 px-4 py-3 text-sm font-medium text-warning sm:col-span-2">
                End date is in the future, so it was clamped to today ({today}). Stats cover {start} → {today}.
              </p>
            )}
          </div>
        )}
        <p className="mt-3 text-sm text-ink-muted" aria-live="polite">Showing: <strong className="text-ink">{rangeLabel}</strong></p>
      </Panel>

      {empty ? (
        <EmptyState icon={<Download className="size-8" aria-hidden />} title="No orders yet in this period"
          line={CONFIGURED
            ? `${effectiveStart} → ${pdfEnd} has no recognised orders, covers or gift sales yet.`
            : `Sample data starts ${formatDate(SAMPLE_START)}; ${formatDateRange(start, effectiveEnd)} has no orders, covers or gift sales. Pick a later range to see stats and enable export.`} />
      ) : (
        <>
          <section className="on-dark rounded-lg bg-secondary p-6 text-on-dark shadow-md sm:p-8" aria-label="Commission saved">
            <p className="eyebrow">Commission saved · {rangeLabel}</p>
            <p className="mt-2 font-display text-5xl font-semibold text-gold-text">{moneyExact(data.saved)}</p>
            <p className="mt-3 max-w-2xl text-on-dark/85">
              Because guests order direct with <strong>0% marketplace commission</strong>. Formula:
              saved = (commissionable base × {formatPercent(RESTAURANT.commissionRate * 100)}) − card fees
              = ({moneyExact(data.base)} × {formatPercent(RESTAURANT.commissionRate * 100)}) − {moneyExact(data.cardFees)}.
              The base excludes tax, tip, delivery fees and gift-card payments. The {formatPercent(RESTAURANT.commissionRate * 100)} assumption is editable in Settings.
            </p>
            <p className="mt-3 flex flex-wrap gap-2">
              <Badge tone="gold">{formatDeltaPercent(data.deltaPct)} vs previous period ({moneyExact(data.prevSaved)})</Badge>
              <Badge tone="dark">{data.orders} direct orders · {moneyExact(data.gmv)} GMV</Badge>
            </p>
          </section>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Total revenue" value={moneyExact(data.revenue)} note={`${formatDeltaPercent(data.deltaPct)} commission saved vs previous period`} tone={data.deltaPct > 0 ? "good" : data.deltaPct < 0 ? "warn" : undefined} />
            <StatCard label="Covers" value={String(data.covers)} note={`${data.orders} direct orders in period`} />
            <StatCard label="No-show rate" value={data.noShowRate} note="Deposits held on 6+ parties keep this low" />
            <StatCard label="Repeat guests" value={data.repeatGuests} note="Booked or ordered more than once" />
            <StatCard label="Gift cards sold" value={moneyExact(data.giftSold)} note="Never expire" />
            <StatCard label="Gift redeemed" value={moneyExact(data.giftRedeemed)} note={`${moneyExact(round2(data.giftSold - data.giftRedeemed))} still outstanding`} />
            <StatCard label="Card fees paid" value={moneyExact(data.cardFees)} note={`${formatPercent(RESTAURANT.cardFeeRate * 100)} of commissionable base`} />
            <StatCard label="Avg direct order" value={moneyExact(data.orders ? round2(data.gmv / data.orders) : 0)} note="GMV ÷ direct orders" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Revenue by channel">
              <Bars rows={data.channels.map((c) => ({ ...c, note: data.revenue ? formatPercent((c.value / data.revenue) * 100, 0) : "—" }))} format={moneyExact} />
            </Panel>
            <Panel title="Covers by daypart">
              {data.dayparts.length === 0 ? (
                <p className="text-ink-muted">No daypart breakdown is available from the backend reports yet.</p>
              ) : (
                <>
                  <Bars rows={data.dayparts} format={(n) => countLabel(n, "cover")} />
                  <p className="mt-3 text-sm text-ink-muted">Peak 7–9 PM carries the room; early dinner is where a direct-booking nudge pays off fastest.</p>
                </>
              )}
            </Panel>
          </div>

          <Panel title="Top dishes">
            {data.topDishes.length === 0 && (
              <p className="text-ink-muted">No top-dishes breakdown is available from the backend reports yet.</p>
            )}
            <div className="hidden overflow-x-auto rounded-md border border-line sm:block">
              <table className="w-full border-collapse text-[15px]">
                <thead><tr className="border-b border-line">
                  <th scope="col" className={thCls}>Dish</th><th scope="col" className={thCls}>Orders</th><th scope="col" className={thCls}>Revenue</th><th scope="col" className={thCls}>Margin</th>
                </tr></thead>
                <tbody>
                  {data.topDishes.map((d) => (
                    <tr key={d.name} className="border-b border-line/60 last:border-0">
                      <td className={`${tdCls} font-medium`}>{d.name}</td><td className={tdCls}>{d.orders}</td>
                      <td className={tdCls}>{moneyExact(d.revenue)}</td><td className={tdCls}>{formatPercent(d.margin, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 sm:hidden">
              {data.topDishes.map((d) => (
                <li key={d.name} className="grid grid-cols-2 gap-3 rounded-md border border-line p-4">
                  <div className="col-span-2"><Cell label="Dish">{d.name}</Cell></div>
                  <Cell label="Orders">{d.orders}</Cell><Cell label="Revenue">{moneyExact(d.revenue)}</Cell>
                  <Cell label="Margin">{formatPercent(d.margin, 0)}</Cell>
                </li>
              ))}
            </ul>
          </Panel>
        </>
      )}

      <Panel title="Export">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={exportCsv} disabled={exportDisabled} loading={generating === "csv"}>
            <Download className="size-4" aria-hidden /> Export CSV
          </Button>
          <Button variant="secondary" onClick={exportPdf} disabled={exportDisabled} loading={generating === "pdf"}>
            <FileDown className="size-4" aria-hidden /> Export PDF
          </Button>
          <Button variant="ghost" onClick={printView} disabled={exportDisabled}>
            <Printer className="size-4" aria-hidden /> Print view
          </Button>
          <p className="text-sm text-ink-muted">
            {exportReason ?? CONFIGURED
              ? `Files: ember-oak-reports_${today}.csv / .pdf — the PDF is generated on the server from live report data for ${effectiveStart} → ${pdfEnd}. Print view prints this page.`
              : `Files: ember-oak-reports_${today}.csv / .pdf — the PDF is generated on the server for ${effectiveStart} → ${pdfEnd} and downloads directly (sample data, labelled inside the PDF). Print view prints this page.`}
          </p>
        </div>
      </Panel>
    </div>
  );
}
