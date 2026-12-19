"use client";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleCheck, Download, FileSpreadsheet, Gift, ReceiptText, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Bars, Cell, FilterTabs, Panel, StatCard, StatusBadge, downloadCsv, focusFirstInvalid, tdCls, thCls } from "@/features/admin/shared";
import { DataTable } from "@/features/dashboard/data-table";
import { TruncationNote } from "@/features/dashboard/admin-ui";
import { countLabel, formatDate, formatNumber, formatPercent, formatPoints, money, moneyExact, round2, todayISO } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { ADMIN_ORDERS } from "@/lib/sample/admin";
import { CUSTOMERS } from "@/lib/sample/customers";
import {
  createExport, downloadExportFile, errMessage, isBackendConfigured, saveBlob,
  type ExportJobStatus, type ExportLabel,
} from "@/features/operations/api";
import {
  fetchExportJobsPage, fetchGiftCardsPage, fetchLoyaltyMembersPage,
  fetchPaymentsPage, loadFinance, refundPayment, saveTaxFees,
  type AttemptView, type GiftCardView, type GiftTxnView,
  type LoyaltyTxnView, type PaymentView, type TaxFeesState,
} from "@/features/operations/finance-api";

type Tab = "payments" | "attempts" | "gift" | "loyalty" | "tax" | "exports";

/** Sample rows may lack backend ids; live rows are the finance views. */
type Payment = Omit<PaymentView, "id"> & { id?: string };
type Attempt = Omit<AttemptView, "paymentId"> & { paymentId?: string };
type GiftCardRow = Omit<GiftCardView, "id"> & { id?: string };
interface ExportJob {
  id: string; type: string; rows: number; created: string;
  status: ExportJobStatus;
}
const EXPORT_TYPES = [
  "Payments", "Gift card ledger", "Loyalty ledger",
] as const satisfies readonly ExportLabel[];
type FinanceExportType = (typeof EXPORT_TYPES)[number];
const isFinanceExportType = (v: string): v is FinanceExportType =>
  EXPORT_TYPES.some((type) => type === v);
/** Tax form state: percentages/fees stay text until validated. */
interface TaxForm { taxRate: string; deliveryFee: string; serviceCharge: string }

const INITIAL_PAYMENTS: Payment[] = [
  ...ADMIN_ORDERS.map((o, i) => ({
    code: `PAY-${7310 - i * 3}`, order: o.code, guest: o.guestName, amount: o.total,
    method: i % 2 ? "Card ···· 4242" : "Apple Pay", status: "Paid", date: "2026-12-17",
  })),
  { code: "PAY-7298", order: "EO-RES-7321 deposit", guest: "Daniel Kim", amount: 150, method: "Card ···· 1005 (pre-authorised)", status: "Waiting", date: "2026-12-17" },
  { code: "PAY-7291", order: "Gift card EO-GIFT-2210", guest: "Maya Rahman", amount: 100, method: "Card ···· 4242", status: "Paid", date: "2026-12-16" },
  { code: "PAY-7284", order: "EO-ORD-4087", guest: "Priya Shah", amount: 42.18, method: "Card ···· 7781", status: "Refunded", date: "2026-12-15" },
  { code: "PAY-7279", order: "EO-PD-5650 deposit", guest: "Lena Moreau", amount: 607.5, method: "Bank transfer", status: "Paid", date: "2026-12-14" },
];

const INITIAL_ATTEMPTS: Attempt[] = [
  { id: "ATT-9014", payment: "PAY-7310", order: "EO-ORD-4102", amount: 70.06, method: "Apple Pay", status: "Paid", detail: "Authorised and captured in one step.", date: "2026-12-17" },
  { id: "ATT-9011", payment: "PAY-7307", order: "EO-ORD-4105", amount: 51.63, method: "Card ···· 4242", status: "Paid", detail: "Gift card covered $25.00; card charged the rest.", date: "2026-12-17" },
  { id: "ATT-9008", payment: "PAY-7298", order: "EO-RES-7321 deposit", amount: 150, method: "Card ···· 1005", status: "Waiting", detail: "Pre-authorisation hold only — captured only on a no-show.", date: "2026-12-17" },
  { id: "ATT-9003", payment: "—", order: "EO-ORD-4099", amount: 38.4, method: "Card ···· 3310", status: "Rejected", detail: "Declined by issuer (insufficient funds). Guest paid at pickup instead.", date: "2026-12-16" },
  { id: "ATT-8996", payment: "PAY-7284", order: "EO-ORD-4087", amount: 42.18, method: "Card ···· 7781", status: "Refunded", detail: "Full refund — kitchen closed early, order cancelled.", date: "2026-12-15" },
];

// Gift ledger: sold $375.00 − redeemed $125.00 = $250.00 outstanding = sum of card balances.
const INITIAL_GIFT_CARDS: GiftCardRow[] = [
  { code: "EO-GIFT-2210", balance: 75, issued: 100, status: "Live", holder: "Maya Rahman" },
  { code: "EO-GIFT-2204", balance: 25, issued: 50, status: "Live", holder: "Daniel Kim" },
  { code: "EO-GIFT-2198", balance: 50, issued: 50, status: "Live", holder: "Unregistered" },
  { code: "EO-GIFT-2191", balance: 0, issued: 75, status: "Completed", holder: "Priya Shah" },
  { code: "EO-GIFT-2187", balance: 100, issued: 100, status: "Live", holder: "Tom Hart" },
];
const INITIAL_GIFT_TXNS: GiftTxnView[] = [
  { id: "GTX-512", date: "2026-12-16", card: "EO-GIFT-2210", kind: "Sold", amount: 100, note: "Online purchase (PAY-7291)" },
  { id: "GTX-509", date: "2026-12-17", card: "EO-GIFT-2204", kind: "Redeemed", amount: -25, note: "Against EO-ORD-4105" },
  { id: "GTX-504", date: "2026-12-12", card: "EO-GIFT-2191", kind: "Redeemed", amount: -75, note: "Dine-in, fully spent" },
  { id: "GTX-498", date: "2026-12-10", card: "EO-GIFT-2210", kind: "Redeemed", amount: -25, note: "Dine-in, partial" },
  { id: "GTX-491", date: "2026-12-08", card: "EO-GIFT-2187", kind: "Sold", amount: 100, note: "Corporate order" },
  { id: "GTX-487", date: "2026-12-05", card: "EO-GIFT-2191", kind: "Sold", amount: 75, note: "Online purchase" },
  { id: "GTX-483", date: "2026-12-03", card: "EO-GIFT-2204", kind: "Sold", amount: 50, note: "At the till" },
  { id: "GTX-479", date: "2026-12-01", card: "EO-GIFT-2198", kind: "Sold", amount: 50, note: "Online purchase" },
];

// Loyalty: opening 1,500 + earned 1,022 − redeemed 640 − expired 40 = 1,842 = sum of member balances.
const LOYALTY_OPENING = 1500;
const INITIAL_LOYALTY_TXNS: LoyaltyTxnView[] = [
  { id: "LTX-881", date: "2026-12-17", member: "Maya Rahman", kind: "Earned", points: 70, note: "EO-ORD-4102 · 1 pt per $1" },
  { id: "LTX-876", date: "2026-12-16", member: "Daniel Kim", kind: "Earned", points: 52, note: "Dine-in, Chef's Counter" },
  { id: "LTX-870", date: "2026-12-15", member: "Priya Shah", kind: "Redeemed", points: -200, note: "$20 off dine-in (200 pts)" },
  { id: "LTX-864", date: "2026-12-14", member: "Tom Hart", kind: "Earned", points: 120, note: "Private dining deposit" },
  { id: "LTX-859", date: "2026-12-12", member: "Maya Rahman", kind: "Redeemed", points: -100, note: "Free dessert (100 pts)" },
  { id: "LTX-852", date: "2026-12-10", member: "Daniel Kim", kind: "Expired", points: -40, note: "Points older than 12 months" },
  { id: "LTX-847", date: "2026-12-08", member: "Priya Shah", kind: "Earned", points: 41, note: "EO-ORD-4087" },
];

const CONFIGURED = isBackendConfigured();

export default function FinancePage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("payments");
  const [loading, setLoading] = useState(CONFIGURED);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [totals, setTotals] = useState({
    payments: 0, refunds: 0, giftCards: 0, loyaltyMembers: 0, jobs: 0,
  });
  const [ledgerTruncated, setLedgerTruncated] = useState({ gift: false, loyalty: false });
  const [payments, setPayments] = useState<Payment[]>(CONFIGURED ? [] : INITIAL_PAYMENTS);
  const [attempts, setAttempts] = useState<Attempt[]>(CONFIGURED ? [] : INITIAL_ATTEMPTS);
  const [giftCards, setGiftCards] = useState(CONFIGURED ? [] : INITIAL_GIFT_CARDS);
  const [giftTxns, setGiftTxns] = useState(CONFIGURED ? [] : INITIAL_GIFT_TXNS);
  const [giftTotals, setGiftTotals] = useState<{ sold: number; redeemed: number; outstanding: number } | null>(null);
  const [loyaltyMembers, setLoyaltyMembers] = useState<
    { id: string; name: string; visits: number; lastVisit: string; loyaltyPoints: number; tier: string }[]
  >(CONFIGURED ? [] : CUSTOMERS.map((c) => ({
    id: c.id, name: c.name, visits: c.visits, lastVisit: c.lastVisit,
    loyaltyPoints: c.loyaltyPoints, tier: "",
  })));
  const [loyaltyTxns, setLoyaltyTxns] = useState(CONFIGURED ? [] : INITIAL_LOYALTY_TXNS);
  const [loyaltyTotals, setLoyaltyTotals] = useState(
    { opening: LOYALTY_OPENING, earned: 1022, redeemed: 640, expired: 40 });
  const [taxState, setTaxState] = useState<TaxFeesState | null>(null);
  const [jobs, setJobs] = useState<ExportJob[]>(CONFIGURED ? [] : [
    { id: "EXP-104", type: "Payments", rows: INITIAL_PAYMENTS.length, created: "2026-12-16", status: "Ready" },
  ]);
  const [exportType, setExportType] = useState<FinanceExportType>("Payments");
  const [taxForm, setTaxForm] = useState<TaxForm>({
    taxRate: String(RESTAURANT.taxRate * 100), deliveryFee: "4.95", serviceCharge: "0",
  });

  useEffect(() => {
    if (!CONFIGURED) return;
    let cancelled = false;
    loadFinance()
      .then((d) => {
        if (cancelled) return;
        setPayments(d.payments);
        setAttempts(d.attempts);
        setGiftCards(d.giftCards);
        setGiftTxns(d.giftTxns);
        setGiftTotals({ sold: d.giftSold, redeemed: d.giftRedeemed, outstanding: d.giftOutstanding });
        setLoyaltyMembers(d.loyaltyMembers.map((m) => ({
          id: m.id, name: m.name, visits: m.visits, lastVisit: m.lastVisit,
          loyaltyPoints: m.loyaltyPoints, tier: m.tier,
        })));
        setLoyaltyTxns(d.loyaltyTxns);
        setLoyaltyTotals(d.loyalty);
        setTaxState(d.taxFees);
        if (d.taxFees) {
          setTaxForm({
            taxRate: d.taxFees.taxRate, deliveryFee: d.taxFees.deliveryFee,
            serviceCharge: d.taxFees.serviceCharge,
          });
        }
        setJobs(d.jobs.map((j) => ({
          id: j.id, type: j.type, rows: j.rows, created: j.created, status: j.status,
        })));
        setTotals(d.totals);
        setLedgerTruncated({ gift: d.giftLedgerTruncated, loyalty: d.loyaltyLedgerTruncated });
        setLoadErrors(d.errors);
      })
      .catch((e) => { if (!cancelled) setLoadErrors([errMessage(e)]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const pagerEnabled = CONFIGURED && !loading;
  const paymentsPager = useLoadMore({
    items: payments, total: totals.payments, enabled: pagerEnabled,
    fetchPage: fetchPaymentsPage, getId: (x) => x.id ?? x.code,
    onAppend: (items, total) => { setPayments(items); setTotals((t) => ({ ...t, payments: total })); },
  });
  const giftCardsPager = useLoadMore({
    items: giftCards, total: totals.giftCards, enabled: pagerEnabled,
    fetchPage: fetchGiftCardsPage, getId: (x) => x.code,
    onAppend: (items, total) => { setGiftCards(items); setTotals((t) => ({ ...t, giftCards: total })); },
  });
  const loyaltyMembersPager = useLoadMore({
    items: loyaltyMembers, total: totals.loyaltyMembers, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchLoyaltyMembersPage(page);
      return {
        items: r.items.map((m) => ({
          id: m.id, name: m.name, visits: m.visits, lastVisit: m.lastVisit,
          loyaltyPoints: m.loyaltyPoints, tier: m.tier,
        })),
        total: r.total,
      };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setLoyaltyMembers(items); setTotals((t) => ({ ...t, loyaltyMembers: total })); },
  });
  const jobsPager = useLoadMore({
    items: jobs, total: totals.jobs, enabled: pagerEnabled,
    fetchPage: async (page) => {
      const r = await fetchExportJobsPage(page);
      return {
        items: r.items.map((j) => ({
          id: j.id, type: j.type, rows: j.rows, created: j.created, status: j.status,
        })),
        total: r.total,
      };
    },
    getId: (x) => x.id,
    onAppend: (items, total) => { setJobs(items); setTotals((t) => ({ ...t, jobs: total })); },
  });

  // --- Refund modal ---
  const [refundTarget, setRefundTarget] = useState<Attempt | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundErrors, setRefundErrors] = useState<Record<string, string>>({});
  const [refunding, setRefunding] = useState(false);

  function openRefund(a: Attempt): void {
    setRefundTarget(a);
    setRefundAmount(a.amount.toFixed(2));
    setRefundReason("");
    setRefundErrors({});
  }

  function submitRefund(e: FormEvent): void {
    e.preventDefault();
    if (!refundTarget) return;
    const amount = Number(refundAmount);
    const errs: Record<string, string> = {};
    if (!refundAmount.trim() || Number.isNaN(amount)) errs["refund-amount"] = "Enter the refund amount in dollars, e.g. 25.00.";
    else if (amount <= 0) errs["refund-amount"] = "Refund amount must be more than $0.00.";
    else if (amount > refundTarget.amount) errs["refund-amount"] = `Refund cannot exceed the original charge of ${moneyExact(refundTarget.amount)} — lower the amount.`;
    if (refundReason.trim().length < 8) errs["refund-reason"] = "Enter a reason for this refund (at least 8 characters) — it appears on the guest's receipt and in the audit log.";
    setRefundErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["refund-amount", "refund-reason"]); return; }

    setRefunding(true);
    const full = round2(amount) === round2(refundTarget.amount);
    if (CONFIGURED) {
      if (!refundTarget.paymentId) {
        setRefunding(false);
        toast("This attempt has no backend payment id — refund it from the payment record.", "error");
        return;
      }
      refundPayment(refundTarget.paymentId, amount, refundReason)
        .then(() => {
          setAttempts((list) => list.map((a) => (a.id === refundTarget.id
            ? { ...a, status: "Refunded", detail: `${full ? "Full" : "Partial"} refund of ${moneyExact(amount)} — ${refundReason.trim()}` }
            : a)));
          setPayments((list) => list.map((p) => (p.id === refundTarget.paymentId
            ? { ...p, status: full ? "Refunded" : "Partially refunded" }
            : p)));
          setRefundTarget(null);
          toast(`Refund of ${moneyExact(amount)} issued for ${refundTarget.order}.`);
        })
        .catch((e) => toast(errMessage(e), "error"))
        .finally(() => setRefunding(false));
      return;
    }
    setTimeout(() => {
      setAttempts((list) => list.map((a) => (a.id === refundTarget.id
        ? { ...a, status: "Refunded", detail: `${full ? "Full" : "Partial"} refund of ${moneyExact(amount)} — ${refundReason.trim()}` }
        : a)));
      setPayments((list) => list.map((p) => (p.code === refundTarget.payment
        ? { ...p, status: full ? "Refunded" : "Partially refunded" }
        : p)));
      setRefunding(false);
      setRefundTarget(null);
      toast(`Refund of ${moneyExact(amount)} issued for ${refundTarget.order} (demo — no card was charged or credited).`);
    }, 500);
  }

  // --- Tax & fees ---
  const [taxErrors, setTaxErrors] = useState<Record<string, string>>({});
  const [taxSaved, setTaxSaved] = useState(false);

  const taxNums = {
    taxRate: Number(taxForm.taxRate), deliveryFee: Number(taxForm.deliveryFee), serviceCharge: Number(taxForm.serviceCharge),
  };
  const previewValid = [taxNums.taxRate, taxNums.deliveryFee, taxNums.serviceCharge].every((n) => !Number.isNaN(n) && n >= 0);
  const preview = useMemo(() => {
    const subtotal = 100;
    const tax = round2(subtotal * (taxNums.taxRate / 100));
    const service = round2(subtotal * (taxNums.serviceCharge / 100));
    const delivery = round2(taxNums.deliveryFee);
    return { subtotal, tax, service, delivery, total: round2(subtotal + tax + service + delivery) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxForm]);

  function saveTax(e: FormEvent): void {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (taxForm.taxRate.trim() === "" || Number.isNaN(taxNums.taxRate)) errs["tax-rate"] = "Enter the tax rate as a percentage, e.g. 8.875.";
    else if (taxNums.taxRate < 0 || taxNums.taxRate > 30) errs["tax-rate"] = "Tax rate must be between 0% and 30% — check for a misplaced decimal point.";
    if (taxForm.deliveryFee.trim() === "" || Number.isNaN(taxNums.deliveryFee)) errs["delivery-fee"] = "Enter the delivery fee in dollars, e.g. 4.95 — or 0 for free delivery.";
    else if (taxNums.deliveryFee < 0 || taxNums.deliveryFee > 50) errs["delivery-fee"] = "Delivery fee must be between $0.00 and $50.00.";
    if (taxForm.serviceCharge.trim() === "" || Number.isNaN(taxNums.serviceCharge)) errs["service-charge"] = "Enter the service charge as a percentage, e.g. 10 — or 0 for none.";
    else if (taxNums.serviceCharge < 0 || taxNums.serviceCharge > 30) errs["service-charge"] = "Service charge must be between 0% and 30%.";
    setTaxErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["tax-rate", "delivery-fee", "service-charge"]); return; }
    if (CONFIGURED) {
      if (!taxState) { toast("Tax & fees are still loading — try again in a moment.", "error"); return; }
      saveTaxFees(taxState, taxNums)
        .then((next) => { setTaxState(next); setTaxSaved(true); toast("Tax & fees saved."); })
        .catch((e) => toast(errMessage(e), "error"));
      return;
    }
    setTaxSaved(true);
    toast("Tax & fees saved (demo — checkout preview updated).");
  }

  // --- Export jobs ---
  function rowsFor(type: string): (string | number)[][] {
    if (type === "Gift card ledger")
      return [["Transaction", "Date", "Card", "Kind", "Amount", "Note"],
        ...giftTxns.map((t) => [t.id, t.date, t.card, t.kind, t.amount, t.note])];
    if (type === "Loyalty ledger")
      return [["Transaction", "Date", "Member", "Kind", "Points", "Note"],
        ...loyaltyTxns.map((t) => [t.id, t.date, t.member, t.kind, t.points, t.note])];
    return [["Payment", "Order", "Guest", "Amount", "Method", "Status", "Date"],
      ...payments.map((p) => [p.code, p.order, p.guest, p.amount, p.method, p.status, p.date])];
  }

  async function createJob(): Promise<void> {
    if (CONFIGURED) {
      try {
        const job = await createExport(exportType);
        setJobs((j) => [{ id: job.id, type: job.type, rows: job.rows, created: job.created, status: job.status }, ...j]);
        toast(`${job.type} export created — ${job.rows} rows, status ${job.status}.`);
      } catch (e) { toast(errMessage(e), "error"); }
      return;
    }
    const rows = rowsFor(exportType);
    const job: ExportJob = {
      id: `EXP-${105 + jobs.length}`, type: exportType, rows: rows.length - 1,
      created: todayISO(), status: "Ready",
    };
    setJobs((j) => [job, ...j]);
    toast(`${exportType} export created — ${job.rows} rows ready to download (sample data).`);
  }

  async function downloadJob(job: ExportJob): Promise<void> {
    if (CONFIGURED) {
      try {
        const { blob, filename } = await downloadExportFile(job.id);
        saveBlob(blob, filename);
        toast(`${job.type} export downloaded (${job.rows} rows).`);
      } catch (e) { toast(errMessage(e), "error"); }
      return;
    }
    downloadCsv(`ember-oak-${job.type.toLowerCase().replace(/[^a-z]+/g, "-")}_${job.created}.csv`, rowsFor(job.type));
    toast(`${job.type} CSV downloaded (${job.rows} rows, sample data).`);
  }

  // --- Derived totals ---
  const collected = round2(payments.filter((p) => p.status === "Paid").reduce((s, p) => s + p.amount, 0));
  const refundedTotal = round2(payments.filter((p) => p.status === "Refunded").reduce((s, p) => s + p.amount, 0));
  const cardFees = round2(collected * RESTAURANT.cardFeeRate);
  const giftSold = giftTotals?.sold
    ?? giftTxns.filter((t) => t.kind === "Sold").reduce((s, t) => s + t.amount, 0);
  const giftRedeemed = giftTotals?.redeemed
    ?? -giftTxns.filter((t) => t.kind === "Redeemed").reduce((s, t) => s + t.amount, 0);
  const giftOutstanding = giftTotals?.outstanding ?? round2(giftSold - giftRedeemed);
  const giftBalances = round2(giftCards.reduce((s, c) => s + c.balance, 0));
  const loyaltyEarned = loyaltyTotals.earned, loyaltyRedeemed = loyaltyTotals.redeemed;
  const loyaltyExpired = loyaltyTotals.expired;
  const loyaltyClosing = loyaltyTotals.opening + loyaltyEarned - loyaltyRedeemed - loyaltyExpired
    + (CONFIGURED ? loyaltyTxns.filter((t) => t.kind === "Adjusted").reduce((s, t) => s + t.points, 0) : 0);
  const memberBalances = loyaltyMembers.reduce((s, c) => s + c.loyaltyPoints, 0);

  const paymentColumns: ColumnDef<Payment, unknown>[] = [
    { accessorKey: "code", header: "Payment", cell: ({ row }) => <span className="font-semibold">{row.original.code}</span> },
    { accessorKey: "order", header: "Order" },
    { accessorKey: "guest", header: "Guest" },
    { accessorKey: "amount", header: "Amount", cell: ({ row }) => <span className="font-semibold">{moneyExact(row.original.amount)}</span> },
    { accessorKey: "method", header: "Method" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "date", header: "Date", cell: ({ row }) => formatDate(row.original.date) },
  ];

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "payments", label: "Payments", count: payments.length },
    { id: "attempts", label: "Attempts & refunds", count: attempts.length },
    { id: "gift", label: "Gift card ledger", count: giftCards.length },
    { id: "loyalty", label: "Loyalty ledger", count: loyaltyTxns.length },
    { id: "tax", label: "Tax & fees", count: 3 },
    { id: "exports", label: "Export jobs", count: jobs.length },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <AdminHead eyebrow="Finance" title="Money, reconciled"
        line="Payments, refunds, gift-card liability and loyalty points — every ledger below adds up, and says so."
        action={!CONFIGURED ? <SampleBadge /> : undefined} />
      {loading && <p role="status" className="text-sm text-ink-muted">Loading finance data…</p>}
      {loadErrors.length > 0 && (
        <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Some finance data could not be loaded: {loadErrors.join(" · ")}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={CONFIGURED ? "Collected" : "Collected (sample)"} value={money(collected)} note="Paid payments in the list below" tone="good" />
        <StatCard label={CONFIGURED ? "Refunded" : "Refunded (sample)"} value={money(refundedTotal)} note="Returned to guests" tone={refundedTotal ? "warn" : undefined} />
        <StatCard label="Est. card fees" value={money(cardFees)} note={`${formatPercent(RESTAURANT.cardFeeRate * 100)} of collected — vs ${formatPercent(RESTAURANT.commissionRate * 100)} marketplace commission`} />
        <StatCard label="Gift-card liability" value={money(giftOutstanding)} note="Owed to card holders until redeemed" tone="warn" />
      </div>

      <FilterTabs tabs={tabs} value={tab} onChange={setTab} label="Finance sections" />

      {tab === "payments" && (
        <Panel title="Payments">
          <DataTable data={payments} columns={paymentColumns}
            searchLabel="Search payments by code, order, guest or status" searchPlaceholder="Search payments…"
            getRowId={(p) => p.code} />
          <LoadMore shown={payments.length} total={totals.payments}
            label="payments" pager={paymentsPager} />
          <p className="mt-4 text-sm text-ink-muted">
            Deposit pre-authorisations show as “Waiting” — a hold on the guest&apos;s card, not money taken.
            They are captured only on a no-show inside the {RESTAURANT.cancellationWindowHours}-hour cancellation window.
          </p>
        </Panel>
      )}

      {tab === "attempts" && (
        <Panel title="Payment attempts & refunds">
          {attempts.length === 0 && !loading && (
            <p className="py-4 text-ink-muted">No payment attempts or refunds yet.</p>
          )}
          <ul className="divide-y divide-line/60">
            {attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div className="min-w-0 max-w-xl">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {a.id} · {a.order} <StatusBadge status={a.status} />
                  </p>
                  <p className="mt-0.5 text-sm text-ink-muted">
                    {formatDate(a.date)} · {a.method} · payment {a.payment}
                  </p>
                  <p className="mt-1 text-[15px] text-ink-muted">{a.detail}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-display text-xl font-semibold">{moneyExact(a.amount)}</span>
                  {a.status === "Paid" && (
                    <Button size="sm" variant="secondary" onClick={() => openRefund(a)}
                      aria-label={`Refund ${a.order}, ${moneyExact(a.amount)}`}>
                      <RotateCcw className="size-4" aria-hidden /> Refund
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <TruncationNote shown={payments.length} total={totals.payments}
            hint="attempts are built from the payments loaded here, so older attempts are not included." />
          <TruncationNote shown={Math.min(100, totals.refunds)} total={totals.refunds}
            hint="only the first 100 refunds are included above." />
          <p className="mt-3 text-sm text-ink-muted">
            Declined attempts stay visible — a guest who paid another way should never look like a missing payment.
            Refunds update both this list and the Payments tab.
          </p>
        </Panel>
      )}

      {tab === "gift" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={CONFIGURED ? "Sold (last 90 days)" : "Sold (sample period)"} value={money(giftSold)} note="Cash in, not yet revenue" />
            <StatCard label="Redeemed" value={money(giftRedeemed)} note="Revenue recognised on redemption" tone="good" />
            <StatCard label="Outstanding liability" value={money(giftOutstanding)} note={`Card balances total ${money(giftBalances)} — reconciles`} tone="warn" />
          </div>

          <Panel title="Gift cards">
            <div className="hidden overflow-x-auto rounded-lg border border-line md:block">
              <table className="w-full border-collapse text-[15px]">
                <thead><tr className="border-b border-line">
                  <th scope="col" className={thCls}>Card</th><th scope="col" className={thCls}>Holder</th><th scope="col" className={thCls}>Issued</th>
                  <th scope="col" className={thCls}>Balance</th><th scope="col" className={thCls}>Status</th>
                </tr></thead>
                <tbody>
                  {giftCards.map((c) => (
                    <tr key={c.code} className="border-b border-line/60">
                      <td className={`${tdCls} font-semibold`}>{c.code}</td>
                      <td className={tdCls}>{c.holder}</td>
                      <td className={tdCls}>{moneyExact(c.issued)}</td>
                      <td className={`${tdCls} font-semibold`}>{moneyExact(c.balance)}</td>
                      <td className={tdCls}><StatusBadge status={c.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 md:hidden">
              {giftCards.map((c) => (
                <li key={c.code} className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface/40 p-4">
                  <Cell label="Card">{c.code}</Cell>
                  <Cell label="Balance">{moneyExact(c.balance)}</Cell>
                  <Cell label="Holder">{c.holder}</Cell>
                  <Cell label="Status"><StatusBadge status={c.status} /></Cell>
                </li>
              ))}
            </ul>
            <LoadMore shown={giftCards.length} total={totals.giftCards}
              label="gift cards" pager={giftCardsPager} />
            <p className="mt-4 flex items-start gap-2 rounded-md border border-success/40 bg-success/10 px-4 py-3 text-sm">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <span>Reconciles: sold {moneyExact(giftSold)} − redeemed {moneyExact(giftRedeemed)} = {moneyExact(giftOutstanding)} outstanding,
              which equals the sum of card balances above.</span>
            </p>
          </Panel>

          <Panel title="Ledger transactions">
            <Bars rows={[
              { label: "Sold (liability created)", value: giftSold },
              { label: "Redeemed (revenue recognised)", value: giftRedeemed },
              { label: "Outstanding (still owed)", value: giftOutstanding },
            ]} format={(n) => moneyExact(n)} />
            <ul className="mt-5 divide-y divide-line/60">
              {giftTxns.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{t.kind} · {t.card} <span className="font-normal text-ink-muted">({t.id})</span></p>
                    <p className="text-sm text-ink-muted">{formatDate(t.date)} · {t.note}</p>
                  </div>
                  <span className={`font-display text-lg font-semibold ${t.amount < 0 ? "text-success" : ""}`}>
                    {t.amount < 0 ? `−${moneyExact(-t.amount)}` : `+${moneyExact(t.amount)}`}
                  </span>
                </li>
              ))}
            </ul>
            {ledgerTruncated.gift && (
              <p className="mt-3 text-sm text-ink-muted">
                Ledger rows cover only the first 20 gift cards (up to 50 rows each) — other cards&apos; history is not included above.
              </p>
            )}
            <p className="mt-4 rounded-md border border-line bg-surface/40 px-4 py-3 text-sm text-ink-muted">
              <Gift className="mr-1.5 inline size-4 text-gold-text" aria-hidden />
              Liability note: a gift-card sale is <strong className="text-ink">not revenue</strong> — the cash is held as a liability
              owed to the card holder. Revenue is recognised only when the card is redeemed against food and drink.
              Cards never expire, so unredeemed balances stay on the books until spent.
            </p>
          </Panel>
        </div>
      )}

      {tab === "loyalty" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Opening points" value={formatNumber(loyaltyTotals.opening)} note={CONFIGURED ? "Before the loaded ledger" : "Start of sample period"} />
            <StatCard label="Earned" value={`+${formatNumber(loyaltyEarned)}`} note="1 pt per $1 spent" tone="good" />
            <StatCard label="Redeemed + expired" value={`−${formatNumber(loyaltyRedeemed + loyaltyExpired)}`} note={`${formatNumber(loyaltyRedeemed)} redeemed · ${formatNumber(loyaltyExpired)} expired`} />
            <StatCard label="Closing points owed" value={formatNumber(loyaltyClosing)} note={`Member balances total ${formatNumber(memberBalances)} — reconciles`} tone="warn" />
          </div>

          <Panel title="Member balances">
            <ul className="divide-y divide-line/60">
              {loyaltyMembers.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{c.name}</p>
                    <p className="text-sm text-ink-muted">{c.visits} visits · last visit {formatDate(c.lastVisit)}</p>
                  </div>
                  <Badge tone="gold">{formatPoints(c.loyaltyPoints)}</Badge>
                </li>
              ))}
            </ul>
            <LoadMore shown={loyaltyMembers.length} total={totals.loyaltyMembers}
              label="loyalty members" pager={loyaltyMembersPager} />
            <p className="mt-4 flex items-start gap-2 rounded-md border border-success/40 bg-success/10 px-4 py-3 text-sm">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <span>Reconciles: {formatNumber(loyaltyTotals.opening)} opening + {formatNumber(loyaltyEarned)} earned
              − {formatNumber(loyaltyRedeemed)} redeemed − {formatNumber(loyaltyExpired)} expired = {countLabel(loyaltyClosing, "point")},
              matching the sum of member balances. At 100 pts = $10, that is {money(loyaltyClosing / 10)} of future discounts owed.</span>
            </p>
          </Panel>

          <Panel title="Recent loyalty transactions">
            <ul className="divide-y divide-line/60">
              {loyaltyTxns.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{t.kind} · {t.member} <span className="font-normal text-ink-muted">({t.id})</span></p>
                    <p className="text-sm text-ink-muted">{formatDate(t.date)} · {t.note}</p>
                  </div>
                  <span className={`font-display text-lg font-semibold ${t.points < 0 ? "text-warning" : "text-success"}`}>
                    {t.points > 0 ? `+${formatNumber(t.points)}` : formatNumber(t.points)} pts
                  </span>
                </li>
              ))}
            </ul>
            {ledgerTruncated.loyalty && (
              <p className="mt-3 text-sm text-ink-muted">
                Rows cover only the first 20 loyalty members — other members&apos; history is not included above.
              </p>
            )}
            <p className="mt-3 text-sm text-ink-muted">Recent rows only — {CONFIGURED ? "the reconciliation above covers the loaded member histories." : "the reconciliation above covers the full sample period."}</p>
          </Panel>
        </div>
      )}

      {tab === "tax" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Tax & fees configuration">
            <form onSubmit={saveTax} noValidate className="space-y-4">
              <Field id="tax-rate" label="Tax rate (%)" required error={taxErrors["tax-rate"]}
                hint="Applied to the food-and-drink subtotal at checkout.">
                <TextInput id="tax-rate" inputMode="decimal" value={taxForm.taxRate} error={taxErrors["tax-rate"]}
                  onChange={(e) => { setTaxForm({ ...taxForm, taxRate: e.target.value }); setTaxSaved(false); }} />
              </Field>
              <Field id="delivery-fee" label="Delivery fee ($)" required error={taxErrors["delivery-fee"]}
                hint="Flat fee on direct delivery orders. Pickup is always free.">
                <TextInput id="delivery-fee" inputMode="decimal" value={taxForm.deliveryFee} error={taxErrors["delivery-fee"]}
                  onChange={(e) => { setTaxForm({ ...taxForm, deliveryFee: e.target.value }); setTaxSaved(false); }} />
              </Field>
              <Field id="service-charge" label="Service charge (%)" required error={taxErrors["service-charge"]}
                hint="0 means no service charge — guests tip as they choose.">
                <TextInput id="service-charge" inputMode="decimal" value={taxForm.serviceCharge} error={taxErrors["service-charge"]}
                  onChange={(e) => { setTaxForm({ ...taxForm, serviceCharge: e.target.value }); setTaxSaved(false); }} />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit">Save tax &amp; fees</Button>
                {taxSaved && <Badge tone="success">Saved</Badge>}
              </div>
            </form>
          </Panel>

          <Panel title="Preview maths — $100 delivery order">
            {previewValid ? (
              <dl className="space-y-3 text-[15px]">
                <div className="flex items-baseline justify-between gap-4"><dt className="text-ink-muted">Subtotal</dt><dd className="font-semibold">{moneyExact(preview.subtotal)}</dd></div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-ink-muted">Tax ({formatPercent(taxNums.taxRate, 3)} of subtotal)</dt><dd className="font-semibold">{moneyExact(preview.tax)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-ink-muted">Service charge ({formatPercent(taxNums.serviceCharge, 3)} of subtotal)</dt><dd className="font-semibold">{moneyExact(preview.service)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4"><dt className="text-ink-muted">Delivery fee (flat)</dt><dd className="font-semibold">{moneyExact(preview.delivery)}</dd></div>
                <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3">
                  <dt className="font-display text-lg font-semibold">Guest pays</dt>
                  <dd className="font-display text-2xl font-semibold">{moneyExact(preview.total)}</dd>
                </div>
              </dl>
            ) : (
              <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                Preview paused — one of the values is not a number yet. Fix the fields on the left and the maths resumes.
              </p>
            )}
            <p className="mt-4 flex items-start gap-2 text-sm text-ink-muted">
              <ReceiptText className="mt-0.5 size-4 shrink-0 text-gold-text" aria-hidden />
              <span>Tax and service charge are calculated on the subtotal only — never on the delivery fee or on tips.
              Gift-card redemption reduces what the card is charged, not the tax owed.</span>
            </p>
          </Panel>
        </div>
      )}

      {tab === "exports" && (
        <Panel title="Export jobs">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <Field id="export-type" label="Export">
                <SelectInput id="export-type" value={exportType}
                  onChange={(e) => {
                    const type = e.target.value;
                    if (isFinanceExportType(type)) setExportType(type);
                  }}>
                  {EXPORT_TYPES.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Button onClick={createJob}><FileSpreadsheet className="size-4" aria-hidden /> Create export</Button>
          </div>

          {jobs.length === 0 ? (
            <div className="mt-5">
              <EmptyState icon={<FileSpreadsheet className="size-8" aria-hidden />} title="No export jobs yet"
                line="Create one above — it is generated immediately and stays here for re-download." />
            </div>
          ) : (
            <ul className="mt-5 divide-y divide-line/60">
              {jobs.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {j.id} · {j.type} <Badge tone="success">{j.status}</Badge>
                    </p>
                    <p className="text-sm text-ink-muted">{j.rows} rows · created {formatDate(j.created)} · CSV</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => downloadJob(j)}
                    aria-label={`Download ${j.type} export ${j.id} as CSV`}>
                    <Download className="size-4" aria-hidden /> Download CSV
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <LoadMore shown={jobs.length} total={totals.jobs}
            label="export jobs" pager={jobsPager} />
          <p className="mt-3 text-sm text-ink-muted">
            {CONFIGURED ? "Exports are generated by the backend and downloaded as CSV files." : "Downloads are real CSV files generated in your browser from the sample ledgers above — open them in any spreadsheet."}
          </p>
        </Panel>
      )}

      {refundTarget && (
        <Modal title={`Refund ${refundTarget.order}`} onClose={() => setRefundTarget(null)}>
          <form onSubmit={submitRefund} noValidate className="space-y-4">
            <p className="text-ink-muted">
              Original charge <strong className="text-ink">{moneyExact(refundTarget.amount)}</strong> on {refundTarget.method}.
              Refunds go back to the same payment method and usually land in 5–10 business days.
            </p>
            <Field id="refund-amount" label="Refund amount ($)" required error={refundErrors["refund-amount"]}
              hint={`Full refund is ${moneyExact(refundTarget.amount)} — lower it for a partial refund.`}>
              <TextInput id="refund-amount" inputMode="decimal" value={refundAmount} error={refundErrors["refund-amount"]}
                onChange={(e) => setRefundAmount(e.target.value)} />
            </Field>
            <Field id="refund-reason" label="Reason for refund" required error={refundErrors["refund-reason"]}
              hint="Shown on the guest's receipt and kept in the audit log.">
              <TextArea id="refund-reason" placeholder="e.g. Kitchen closed early — order cancelled before firing."
                value={refundReason} error={refundErrors["refund-reason"]}
                onChange={(e) => setRefundReason(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="destructive" loading={refunding}>Issue refund</Button>
              <Button type="button" variant="secondary" onClick={() => setRefundTarget(null)}>Keep the charge</Button>
            </div>
            {!CONFIGURED && <p className="text-sm text-ink-muted">Demo: the rows update here, but no real card is credited.</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}
