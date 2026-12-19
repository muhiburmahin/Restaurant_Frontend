"use client";
import { Calendar, Gift, LayoutDashboard, Minus, Plus, Settings, ShoppingBag, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, EmptyState, SampleBadge, Skeleton } from "@/components/ui/misc";
import dynamic from "next/dynamic";
import { useToast } from "@/components/ui/toast";
import { Cell, Panel, StatCard, StatusBadge, Toggle } from "@/features/admin/shared";
import {
  buildPreferencesPatch, buildProfilePatch, cancelOrder, cancelReservation,
  changePassword, checkGiftBalance,
  deleteAccount, fetchLoyalty, fetchLoyaltyTransactions, fetchOrder,
  fetchOrders, fetchPreferences, fetchReservation, fetchReservations,
  labelTo24h, modifyReservation, redeemQuote, reorderDish, reorderOrder,
  summarizeReorder, updatePreferences, updateProfile,
  SAMPLE_BOOKINGS, SAMPLE_LEDGER, SAMPLE_LOYALTY, SAMPLE_ORDERS, SAMPLE_PREFERENCES,
  type BookingView, type LedgerRow, type LoyaltyView, type OrderView,
  type PreferencesView, type ProfileView,
} from "@/features/account/account-api";
import type { ChangePasswordInput } from "@/features/account/schemas";
import { PasswordField } from "@/features/auth/password-field";
import { useCart } from "@/features/cart/cart-context";
import { countLabel, formatDate, formatNumber, formatPhone, formatPoints, money, moneyExact } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { CUSTOMERS } from "@/lib/sample/customers";
import { DISHES } from "@/lib/sample/menu";
import { cn } from "@/lib/utils";
import { apiErrorMessage, fetchMe, isBackendConfigured, logout, mapFieldErrors } from "@/lib/api/client";
import { clearAuthSession, readAuthSession, type AuthUser } from "@/lib/auth/session";

// Radix dialog loads only when a modify/cancel/delete modal first opens.
const Modal = dynamic(() => import("@/components/ui/modal").then((m) => m.Modal), { ssr: false });

type Tab = "overview" | "bookings" | "orders" | "loyalty" | "preferences";
const TABS: { id: Tab; label: string; icon: typeof Calendar }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "bookings", label: "Bookings", icon: Calendar },
  { id: "orders", label: "Orders", icon: ShoppingBag },
  { id: "loyalty", label: "Loyalty", icon: Star },
  { id: "preferences", label: "Preferences", icon: Settings },
];

const TIME_OPTIONS: readonly string[] = [
  "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM",
  "7:30 PM", "8:00 PM", "8:30 PM", "9:00 PM",
];
const depositFor = (party: number, area: string): number =>
  party >= RESTAURANT.depositThreshold || area === "Chef's Counter" ? party * RESTAURANT.depositPerGuest : 0;

type Section = "bookings" | "orders" | "loyalty" | "preferences";

/**
 * My Account. Demo mode: labelled sample data, local-only changes.
 * Backend configured: real /account/* + /auth/me data with loading,
 * per-section error + retry, and empty states — sample data is
 * never shown. Preferences tab also carries profile (PATCH
 * /auth/me) and change-password (POST /auth/change-password —
 * backend revokes all sessions, so success signs out to /login).
 */
export default function AccountPage() {
  const { toast } = useToast();
  const router = useRouter();
  const cart = useCart();
  const configured = isBackendConfigured();

  const [me, setMe] = useState<AuthUser | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [bookings, setBookings] = useState<BookingView[]>(SAMPLE_BOOKINGS);
  const [orders, setOrders] = useState<OrderView[]>(SAMPLE_ORDERS);
  const [loyalty, setLoyalty] = useState<LoyaltyView>(SAMPLE_LOYALTY);
  const [ledger, setLedger] = useState<LedgerRow[]>(SAMPLE_LEDGER);
  const [totals, setTotals] = useState<{
    bookings: number; orders: number; ledger: number;
  }>({
    bookings: SAMPLE_BOOKINGS.length, orders: SAMPLE_ORDERS.length,
    ledger: SAMPLE_LEDGER.length,
  });
  const [prefs, setPrefs] = useState<PreferencesView>(SAMPLE_PREFERENCES);
  // Transactional email consent is write-only in the backend (the
  // preferences GET does not return it); assumed on until changed,
  // and only sent when the guest actually toggles it.
  const [emailReceipts, setEmailReceipts] = useState(true);
  const [allergy, setAllergy] = useState(SAMPLE_PREFERENCES.allergenNotes);
  const [loading, setLoading] = useState(configured);
  const [errors, setErrors] = useState<Partial<Record<Section, string>>>({});
  const [modify, setModify] = useState<BookingView | null>(null);
  const [cancel, setCancel] = useState<BookingView | null>(null);
  const [cancelOrd, setCancelOrd] = useState<OrderView | null>(null);
  const [busy, setBusy] = useState(false);
  const [giftCode, setGiftCode] = useState("");
  const [giftResult, setGiftResult] = useState<string | null>(null);
  const [giftError, setGiftError] = useState<string | undefined>();
  const [giftBalanceCents, setGiftBalanceCents] = useState<number | null>(null);
  const [quoteText, setQuoteText] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | undefined>();
  const [deleted, setDeleted] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileView>({
    firstName: "Maya", lastName: "Rahman",
    phone: "(555) 010-2211", email: "maya@example.com",
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState<ChangePasswordInput>({
    currentPassword: "", newPassword: "", confirmPassword: "",
  });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const loadStarted = useRef(false);
  const bookingsPager = useLoadMore({
    items: bookings, total: totals.bookings, enabled: configured && !loading,
    fetchPage: async (page) => {
      const r = await fetchReservations(page);
      return { items: r.data, total: r.total };
    },
    getId: (b) => b.id,
    onAppend: (items, total) => {
      setBookings(items); setTotals((t) => ({ ...t, bookings: total }));
    },
  });
  const ordersPager = useLoadMore({
    items: orders, total: totals.orders, enabled: configured && !loading,
    fetchPage: async (page) => {
      const r = await fetchOrders(page);
      return { items: r.data, total: r.total };
    },
    getId: (o) => o.id,
    onAppend: (items, total) => {
      setOrders(items); setTotals((t) => ({ ...t, orders: total }));
    },
  });
  const ledgerPager = useLoadMore({
    items: ledger, total: totals.ledger, enabled: configured && !loading,
    fetchPage: async (page) => {
      const r = await fetchLoyaltyTransactions(page);
      return { items: r.data, total: r.total };
    },
    getId: (r) => r.id,
    onAppend: (items, total) => {
      setLedger(items); setTotals((t) => ({ ...t, ledger: total }));
    },
  });

  const loadSection = useCallback(async (section: Section) => {
    try {
      if (section === "bookings") {
        const res = await fetchReservations();
        setBookings(res.data);
        setTotals((t) => ({ ...t, bookings: res.total }));
      }
      if (section === "orders") {
        const res = await fetchOrders();
        setOrders(res.data);
        setTotals((t) => ({ ...t, orders: res.total }));
      }
      if (section === "loyalty") {
        const [summary, txns] = await Promise.all([
          fetchLoyalty(), fetchLoyaltyTransactions(),
        ]);
        setLoyalty(summary.data);
        setLedger(txns.data);
        setTotals((t) => ({ ...t, ledger: txns.total }));
      }
      if (section === "preferences") {
        const res = await fetchPreferences();
        setPrefs(res.data);
        setAllergy(res.data.allergenNotes);
      }
      setErrors((prev) => ({ ...prev, [section]: undefined }));
    } catch (error) {
      setErrors((prev) => ({ ...prev, [section]: apiErrorMessage(error) }));
    }
  }, []);

  // Route guard + data load (backend configured only). Demo mode
  // keeps the labelled sample page and never fetches.
  useEffect(() => {
    if (!configured || loadStarted.current) return;
    loadStarted.current = true;
    if (!readAuthSession()) {
      router.replace("/login");
      return;
    }
    void (async () => {
      try {
        const user = await fetchMe();
        if (!user) {
          router.replace("/login");
          return;
        }
        setMe(user);
        setProfile({
          firstName: user.firstName, lastName: user.lastName ?? "",
          phone: user.phone ?? "", email: user.email,
        });
      } catch {
        router.replace("/login");
        return;
      }
      await Promise.allSettled([
        loadSection("bookings"), loadSection("orders"),
        loadSection("loyalty"), loadSection("preferences"),
      ]);
      setLoading(false);
    })();
  }, [configured, loadSection, router]);

  async function onSignOut() {
    await logout();
    router.push("/login");
  }

  const sampleCustomer = CUSTOMERS[0];
  const points = loyalty.points;
  const next = useMemo(
    () => bookings.find(
      (b) => (b.statusRaw === "CONFIRMED" || b.statusRaw === "PENDING") && b.hoursUntil >= 0,
    ),
    [bookings],
  );
  const upcomingCount = bookings.filter((b) => b.canCancel).length;

  function depositText(b: BookingView): string {
    if (!configured) {
      const d = depositFor(b.partySize, b.area);
      return d ? `${money(d)} pre-authorised` : "not required";
    }
    return b.depositCents
      ? `${moneyExact(b.depositCents / 100)} deposit${b.depositStatus ? ` (${b.depositStatus.toLowerCase()})` : ""}`
      : "not required";
  }

  /* ------------------------------ bookings ----------------------------- */

  async function openModify(b: BookingView) {
    // No setTab here: switching tab on open unmounts the overview
    // opener button, so modal focus-return dropped to <body>
    // (QA batch 27). The bookings list updates in place on save.
    if (!configured) { setModify({ ...b }); return; }
    try {
      // Fresh detail (canModify/deposit may have moved since the list).
      setModify({ ...(await fetchReservation(b.id)).data });
    } catch (error) {
      toast(apiErrorMessage(error), "error");
      setModify({ ...b });
    }
  }

  async function openCancel(b: BookingView) {
    // See openModify: no tab switch on open (focus-return). 
    if (!configured) { setCancel(b); return; }
    try {
      setCancel((await fetchReservation(b.id)).data);
    } catch (error) {
      toast(apiErrorMessage(error), "error");
      setCancel(b);
    }
  }

  async function saveModify() {
    if (!modify) return;
    const time24 = labelTo24h(modify.timeLabel) ?? modify.time24;
    setBusy(true);
    try {
      const res = await modifyReservation(modify, modify.partySize, time24);
      setBookings((bs) => bs.map((b) => (b.id === res.data.booking.id ? res.data.booking : b)));
      setModify(null);
      if (res.isSample) {
        toast(`Booking ${modify.code} updated: party of ${modify.partySize} at ${modify.timeLabel}.`);
      } else if (res.data.paymentPending && res.data.additionalDepositDueCents > 0) {
        toast(
          `Booking ${modify.code} updated. An additional deposit of ${moneyExact(res.data.additionalDepositDueCents / 100)} still needs payment — please call ${RESTAURANT.phone} to complete it.`,
          "error",
        );
      } else if (res.data.depositRefundCents > 0) {
        toast(`Booking ${modify.code} updated. ${moneyExact(res.data.depositRefundCents / 100)} of deposit will be refunded.`);
      } else {
        toast(`Booking ${modify.code} updated: party of ${res.data.booking.partySize} at ${res.data.booking.timeLabel}.`);
      }
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancelBooking() {
    if (!cancel) return;
    const demoDeposit = depositFor(cancel.partySize, cancel.area);
    const demoForfeit = cancel.hoursUntil >= RESTAURANT.cancellationWindowHours ? 0 : demoDeposit;
    setBusy(true);
    try {
      const res = await cancelReservation(cancel);
      setBookings((bs) => bs.map((b) => (b.id === res.data.booking.id ? res.data.booking : b)));
      setCancel(null);
      if (res.isSample) {
        toast(demoForfeit
          ? `Booking cancelled. ${moneyExact(demoForfeit)} deposit forfeited per policy.`
          : "Booking cancelled free of charge. Any hold is released.");
      } else if (res.data.depositRefundPending) {
        toast(`Booking cancelled. Your ${moneyExact(res.data.depositRefundCents / 100)} deposit refund is queued and will follow.`);
      } else if (res.data.depositForfeitCents > 0) {
        toast(`Booking cancelled. ${moneyExact(res.data.depositForfeitCents / 100)} deposit forfeited per policy.`);
      } else {
        toast("Booking cancelled free of charge. Any hold is released.");
      }
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  /* ------------------------------- orders ------------------------------ */

  async function reorder(order: OrderView) {
    if (!configured) {
      const soldOut: string[] = [];
      let added = 0;
      for (const item of order.items) {
        const dish = DISHES.find((d) => d.id === item.menuItemId);
        if (!dish) continue;
        if (dish.isSoldOut) soldOut.push(dish.name);
        else { cart.add(dish, item.qty); added += item.qty; }
      }
      if (soldOut.length && added) toast(`${soldOut.join(", ")} is sold out today, so it was left out of your cart. The other ${added} item${added > 1 ? "s were" : " was"} added.`, "error");
      else if (soldOut.length) toast(`${soldOut.join(", ")} is sold out today — nothing was added to your cart.`, "error");
      else toast(`Order ${order.code} added to your cart (${countLabel(added, "item")}).`);
      if (added) cart.setDrawerOpen(true);
      return;
    }
    setBusy(true);
    try {
      const res = await reorderOrder(order.id);
      const { addable, unavailable, withModifiers } = summarizeReorder(res.data);
      let added = 0;
      for (const line of addable) {
        const dish = reorderDish(line);
        if (dish) { cart.add(dish, line.quantity, line.note ?? undefined); added += line.quantity; }
      }
      if (unavailable.length) {
        toast(
          `${unavailable.map((l) => l.unavailableReason ? `${l.name} (${l.unavailableReason})` : l.name).join(", ")} could not be reordered and was left out.${added ? ` The other ${added} item${added > 1 ? "s were" : " was"} added at today's prices.` : " Nothing was added to your cart."}`,
          "error",
        );
      } else if (added) {
        toast(`Order ${order.code} added to your cart (${countLabel(added, "item")} at today's prices).`);
      } else {
        toast(`Nothing from order ${order.code} can be reordered right now.`, "error");
      }
      if (withModifiers > 0) {
        toast("Some dishes had options/modifiers that could not be carried into the cart — please check those items before checkout.", "error");
      }
      if (added) cart.setDrawerOpen(true);
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function openCancelOrder(order: OrderView) {
    if (!configured) { setCancelOrd(order); return; }
    try {
      setCancelOrd((await fetchOrder(order.id)).data);
    } catch (error) {
      toast(apiErrorMessage(error), "error");
      setCancelOrd(order);
    }
  }

  async function confirmCancelOrder() {
    if (!cancelOrd) return;
    setBusy(true);
    try {
      const res = await cancelOrder(cancelOrd);
      setOrders((os) => os.map((o) => (o.id === res.data.id ? res.data : o)));
      setCancelOrd(null);
      toast(`Order ${res.data.code} cancelled. Any card payment is refunded to the original card.`);
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  /* --------------------------- gift + loyalty -------------------------- */

  async function checkGift() {
    const code = giftCode.trim().toUpperCase();
    if (!code || (!configured && !/^EO-GIFT-\d{4}$/.test(code))) {
      setGiftResult(null);
      setGiftError(configured
        ? "Enter the full gift card code from the card or email."
        : "Enter the full gift card code, e.g. EO-GIFT-2500.");
      document.getElementById("gift-code")?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await checkGiftBalance(code);
      setGiftError(undefined);
      if (res.isSample && !res.data.found) {
        setGiftResult(`No balance found for ${code} in this demo. Try the sample code EO-GIFT-2500.`);
        setGiftBalanceCents(null);
      } else {
        setGiftBalanceCents(res.data.balanceCents);
        setGiftResult(res.isSample
          ? `Balance ${moneyExact(res.data.balanceCents / 100)} remaining of $100.00. Gift cards never expire; partial redemption is fine.`
          : `Balance ${moneyExact(res.data.balanceCents / 100)} remaining. Gift cards never expire; partial redemption is fine.`);
      }
    } catch (error) {
      setGiftResult(null);
      setGiftError(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function onRedeemQuote() {
    if (!configured) {
      toast("Demo: $25 loyalty credit would apply at checkout (500 pts), leaving 217 pts.");
      return;
    }
    if (points < loyalty.redeemPoints) {
      toast(`You need ${countLabel(loyalty.redeemPoints, "point")} to redeem ${moneyExact(loyalty.redeemValueCents / 100)} — you have ${formatNumber(points)}.`, "error");
      return;
    }
    setBusy(true);
    try {
      const res = await redeemQuote(loyalty.redeemPoints);
      setQuoteText(
        `${countLabel(res.data.points, "point")} = ${moneyExact(res.data.valueCents / 100)} off, leaving ${countLabel(res.data.balanceAfter, "point")}. ${res.data.note}`,
      );
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- preferences --------------------------- */

  async function applyPreferences(
    next: Partial<PreferencesView & { emailReceipts: boolean }>,
    successToast: string,
  ) {
    if (!configured) {
      setPrefs((p) => ({ ...p, ...next }));
      if (next.emailReceipts !== undefined) setEmailReceipts(next.emailReceipts);
      toast(successToast);
      return;
    }
    const patch = buildPreferencesPatch({ ...prefs, emailReceipts }, next);
    if (Object.keys(patch).length === 0) { toast(successToast); return; }
    setBusy(true);
    try {
      const res = await updatePreferences(patch, prefs);
      setPrefs(res.data);
      setAllergy(res.data.allergenNotes);
      if (next.emailReceipts !== undefined) setEmailReceipts(next.emailReceipts);
      toast(successToast);
    } catch (error) {
      toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }


  /* --------------------- profile + change password -------------------- */

  async function saveProfile() {
    const [{ profileSchema }, { fieldErrors }] = await Promise.all([
      import("@/features/account/schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const parsed = profileSchema.safeParse(profile);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setProfileErrors(errs);
      const first = ["firstName", "lastName", "phone"].find((f) => errs[f]);
      if (first) document.getElementById(`profile-${first}`)?.focus();
      return;
    }
    setProfileErrors({});
    const next: ProfileView = { ...profile, ...parsed.data };
    const patch = buildProfilePatch(
      configured && me
        ? { firstName: me.firstName, lastName: me.lastName ?? "", phone: me.phone ?? "", email: me.email }
        : profile,
      next,
    );
    if (configured && Object.keys(patch).length === 0) {
      toast("No changes to save.");
      return;
    }
    setBusy(true);
    try {
      const res = await updateProfile(patch, profile);
      setProfile(res.data);
      if (!res.isSample) {
        setMe((m) => m ? {
          ...m, firstName: res.data.firstName,
          lastName: res.data.lastName || null, phone: res.data.phone || null,
        } : m);
      }
      toast(res.isSample ? "Profile saved (demo)." : "Profile saved.");
    } catch (error) {
      const errs = mapFieldErrors(error);
      setProfileErrors(errs);
      const first = ["firstName", "lastName", "phone"].find((f) => errs[f]);
      if (first) document.getElementById(`profile-${first}`)?.focus();
      else toast(apiErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function submitChangePassword() {
    const [{ changePasswordSchema }, { fieldErrors }] = await Promise.all([
      import("@/features/account/schemas"),
      import("@/lib/validation/schemas"),
    ]);
    const parsed = changePasswordSchema.safeParse(pw);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setPwErrors(errs);
      const first = ["currentPassword", "newPassword", "confirmPassword"].find((f) => errs[f]);
      if (first) document.getElementById(`pw-${first}`)?.focus();
      return;
    }
    setPwErrors({});
    setBusy(true);
    try {
      const res = await changePassword(parsed.data.currentPassword, parsed.data.newPassword);
      setPw({ currentPassword: "", newPassword: "", confirmPassword: "" });
      if (res.isSample) {
        toast("Password changed (demo — nothing was saved).");
      } else {
        // Backend revoked every session; sign out locally and re-login.
        clearAuthSession();
        toast(res.data.message);
        router.push("/login");
      }
    } catch (error) {
      const errs = mapFieldErrors(error);
      // Wrong current password arrives as a plain 401 message.
      if (!errs.currentPassword && !errs.newPassword) {
        errs.currentPassword = apiErrorMessage(error);
      }
      setPwErrors(errs);
      const first = ["currentPassword", "newPassword"].find((f) => errs[f]);
      if (first) document.getElementById(`pw-${first}`)?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (configured && !deletePassword) {
      setDeleteError("Enter your password to confirm deletion.");
      document.getElementById("delete-password")?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await deleteAccount(deletePassword);
      setDeleteOpen(false);
      if (!res.isSample) clearAuthSession();
      setDeleted(res.data.message);
      toast(res.isSample ? "Demo account deleted." : "Your account has been deleted.");
    } catch (error) {
      setDeleteError(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (deleted) return (
    <div className="container-x py-14">
      <EmptyState icon={<Trash2 className="size-8" aria-hidden />} title={configured ? "Account deleted" : "Demo account deleted"}
        line={configured
          ? `${deleted} Guest booking and ordering still work with just a name and phone.`
          : "In production this erases your profile, points and preferences. Guest booking and ordering still work with just a name and phone."}
        action={<ButtonLink href="/">Back to Ember &amp; Oak</ButtonLink>} />
    </div>
  );

  const headerName = configured ? (me?.firstName ?? "there") : sampleCustomer.name.split(" ")[0];
  const headerLine = configured
    ? me
      ? `${me.email}${me.phone ? ` · ${formatPhone(me.phone)}` : ""} · ${prefs.visitCount} visits · ${money(prefs.lifetimeSpendCents / 100)} lifetime spend`
      : "Loading your account…"
    : `${sampleCustomer.email} · ${sampleCustomer.phone} · ${sampleCustomer.visits} visits · ${money(sampleCustomer.lifetimeSpend)} lifetime spend`;

  const sectionError = (section: Section) => errors[section] ? (
    <Panel title="Could not load this section">
      <p role="alert" className="text-ink-muted">{errors[section]}</p>
      <Button size="sm" variant="secondary" className="mt-4"
        onClick={() => void loadSection(section)}>Try again</Button>
    </Panel>
  ) : null;

  return (
    <div className="container-x py-10 sm:py-14">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Your account</p>
          <h1 className="mt-1 break-words font-display text-4xl font-semibold">Hello, {headerName}</h1>
          <p className="mt-2 break-words text-ink-muted [overflow-wrap:anywhere]">{headerLine}</p>
        </div>
        {!configured && <SampleBadge />}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Account" className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-pressed={tab === t.id}
              className={cn("flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-4 text-[15px] font-semibold",
                tab === t.id ? "bg-secondary text-on-dark" : "border border-line bg-surface/60 hover:border-gold-text")}>
              <t.icon className="size-5" aria-hidden />{t.label}
            </button>
          ))}
          <button type="button" onClick={onSignOut} className="flex min-h-11 shrink-0 items-center px-4 text-left text-[15px] font-medium text-ink-muted underline-offset-4 hover:underline">Sign out</button>
        </nav>

        <div className="min-w-0 space-y-6">
          {loading ? (
            <div role="status" aria-label="Loading your account" className="space-y-4">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-40 w-full" />
              <p className="text-ink-muted">Loading your bookings, orders and points…</p>
            </div>
          ) : (
          <>
          {tab === "overview" && (
            <>
              {sectionError("loyalty")}
              {sectionError("bookings")}
              <div className="grid gap-4 sm:grid-cols-3">
                <StatCard label="Loyalty points" value={formatPoints(points)}
                  note={`${formatPoints(loyalty.redeemPoints)} = ${money(loyalty.redeemValueCents / 100)} · ${formatNumber(loyalty.earnPointsPerDollar)} pt per $1`} tone="good" />
                <StatCard label="Next booking" value={next ? next.timeLabel : "None"} note={next ? `${formatDate(next.date)} · party of ${next.partySize} · ${next.area}` : "Book a table to see it here"} />
                <StatCard label="Gift balance"
                  value={configured
                    ? (giftBalanceCents !== null ? moneyExact(giftBalanceCents / 100) : "—")
                    : "$75.00"}
                  note={configured ? "Check a card below to see its balance" : "Sample card EO-GIFT-2500 · never expires"} />
              </div>
              <Panel title="Next booking" action={!configured ? <SampleBadge /> : undefined}>
                {next ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-display text-2xl font-semibold">{formatDate(next.date)} · {next.timeLabel}</p>
                      <p className="mt-1 text-ink-muted">{next.code} · Party of {next.partySize} · {next.area}{next.occasion ? ` · ${next.occasion}` : ""} · Deposit {depositText(next)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {next.canModify && <Button size="sm" variant="secondary" onClick={() => void openModify(next)}>Modify</Button>}
                      {next.canCancel && <Button size="sm" variant="ghost" onClick={() => void openCancel(next)}>Cancel booking</Button>}
                    </div>
                  </div>
                ) : <p className="text-ink-muted">No upcoming booking. <Link href="/reservations" className="font-semibold text-gold-text underline underline-offset-4">Book a table</Link></p>}
              </Panel>
              <div className="grid gap-4 sm:grid-cols-2">
                <Panel title="Points, at a glance">
                  <p className="text-ink-muted">
                    You have <strong className="text-ink">{countLabel(points, "point")}</strong>
                    {loyalty.redeemableValueCents > 0
                      ? <> — enough to redeem <strong className="text-ink">{money(loyalty.redeemableValueCents / 100)}</strong> now{configured ? <> ({loyalty.tier} tier)</> : <>, with {countLabel(points - loyalty.redeemPoints, "point")} left over</>}.</>
                      : <> — {countLabel(loyalty.pointsToNextReward, "more point", "more points")} reaches your next {money(loyalty.redeemValueCents / 100)} reward.</>}
                    {" "}Points are added after each paid visit and never expire while your account is active.
                  </p>
                  <Button size="sm" className="mt-4" onClick={() => setTab("loyalty")}>See points ledger</Button>
                </Panel>
                <GiftCheck code={giftCode} setCode={setGiftCode} error={giftError} result={giftResult}
                  configured={configured} busy={busy} onCheck={() => void checkGift()} />
              </div>
            </>
          )}

          {tab === "bookings" && (
            sectionError("bookings") ?? (
            <Panel title={`Your bookings (${upcomingCount} upcoming)`} action={<ButtonLink href="/reservations" size="sm">Book another table</ButtonLink>}>
              {bookings.length === 0 ? (
                <EmptyState icon={<Calendar className="size-8" aria-hidden />} title="No bookings yet"
                  line="When you book a table while signed in, it will appear here so you can modify or cancel it."
                  action={<ButtonLink href="/reservations">Book a table</ButtonLink>} />
              ) : (
              <ul className="divide-y divide-line">
                {bookings.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p className="font-display text-xl font-semibold">{formatDate(b.date)} · {b.timeLabel}</p>
                      <p className="mt-0.5 text-sm text-ink-muted">{b.code} · Party of {b.partySize} · {b.area}{b.occasion ? ` · ${b.occasion}` : ""}</p>
                      <p className="mt-1 text-sm">Deposit: {configured
                        ? depositText(b)
                        : depositFor(b.partySize, b.area)
                          ? `${money(depositFor(b.partySize, b.area))} pre-authorised (${money(RESTAURANT.depositPerGuest)} × ${countLabel(b.partySize, "guest")})`
                          : "not required (party under 6, not Chef's Counter)"}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={b.status} />
                      {b.canModify && <Button size="sm" variant="secondary" onClick={() => void openModify(b)}>Modify</Button>}
                      {b.canCancel && <Button size="sm" variant="ghost" onClick={() => void openCancel(b)}>Cancel</Button>}
                    </div>
                  </li>
                ))}
              </ul>
              )}
              <LoadMore shown={bookings.length} total={totals.bookings}
                label="bookings" pager={bookingsPager} />
              <p className="mt-2 text-sm text-ink-muted">Policy: free cancellation up to {countLabel(RESTAURANT.cancellationWindowHours, "hour")} before your slot. Inside {countLabel(RESTAURANT.cancellationWindowHours, "hour")}, a deposit (parties of {RESTAURANT.depositThreshold}+ and the Chef&apos;s Counter, {money(RESTAURANT.depositPerGuest)}/guest) is forfeited on cancel or no-show.</p>
            </Panel>
            )
          )}

          {tab === "orders" && (
            sectionError("orders") ?? (
            <Panel title="Order history" action={!configured ? <SampleBadge /> : undefined}>
              {orders.length === 0 ? (
                <EmptyState icon={<ShoppingBag className="size-8" aria-hidden />} title="No orders yet"
                  line="Orders you place while signed in will appear here, ready to reorder in one tap."
                  action={<ButtonLink href="/order">Order food</ButtonLink>} />
              ) : (
              <ul className="divide-y divide-line">
                {orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p className="font-semibold">{o.code} · {o.type} · {moneyExact(o.total)}</p>
                      <p className="mt-0.5 text-sm text-ink-muted">{o.date ? `${formatDate(o.date)} — ` : ""}{o.items.map((i) => {
                        const dish = !i.name && i.menuItemId ? DISHES.find((x) => x.id === i.menuItemId) : undefined;
                        const name = i.name || dish?.name || "Item";
                        return `${name} ×${i.qty}${dish?.isSoldOut ? " (sold out today)" : ""}`;
                      }).join(", ")}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={o.status} />
                      {o.canCancel && <Button size="sm" variant="ghost" onClick={() => void openCancelOrder(o)}>Cancel order</Button>}
                      {o.canReorder && <Button size="sm" loading={busy} onClick={() => void reorder(o)}>Reorder</Button>}
                    </div>
                  </li>
                ))}
              </ul>
              )}
              <LoadMore shown={orders.length} total={totals.orders}
                label="orders" pager={ordersPager} />
              <p className="mt-2 text-sm text-ink-muted">Reorder checks today&apos;s menu first — sold-out dishes are left out and named, never silently swapped. Prices are today&apos;s prices.</p>
            </Panel>
            )
          )}

          {tab === "loyalty" && (
            sectionError("loyalty") ?? (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <StatCard label="Balance" value={formatPoints(points)} note={configured ? `${loyalty.tier} tier · ${countLabel(loyalty.lifetimePoints, "lifetime point", "lifetime points")}` : "Ledger below reconciles to this total"} tone="good" />
                <StatCard label="Redeemable now" value={money(loyalty.redeemableValueCents / 100)}
                  note={loyalty.redeemableValueCents > 0
                    ? `${formatPoints(loyalty.redeemPoints)} · ${formatPoints(points - loyalty.redeemPoints)} would remain`
                    : `${formatPoints(loyalty.pointsToNextReward)} to your first reward`} />
                <StatCard label="Next reward" value={formatPoints(loyalty.pointsToNextReward)}
                  note={configured && loyalty.nextTier
                    ? `to the next ${money(loyalty.redeemValueCents / 100)} · ${formatPoints(loyalty.nextTier.pointsToGo)} to ${loyalty.nextTier.name}`
                    : `to reach ${formatPoints(loyalty.redeemPoints * 2)} = ${money((loyalty.redeemValueCents * 2) / 100)}`} />
              </div>
              <Panel title="Points ledger" action={!configured ? <SampleBadge /> : undefined}>
                {ledger.length === 0 ? (
                  <p className="text-ink-muted">No points activity yet. Points appear here after each paid visit — {countLabel(loyalty.earnPointsPerDollar, "point")} per $1.</p>
                ) : (
                <>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full border-collapse text-[15px]">
                    <thead><tr className="border-b border-line text-left text-[12.5px] uppercase tracking-wide text-ink-muted">
                      <th scope="col" className="py-2 pr-4">Date</th><th scope="col" className="py-2 pr-4">Activity</th><th scope="col" className="py-2 pr-4 text-right">Points</th><th scope="col" className="py-2 text-right">Balance</th>
                    </tr></thead>
                    <tbody>
                      {ledger.map((r) => (
                        <tr key={r.id} className="border-b border-line/60">
                          <td className="py-2.5 pr-4">{r.date ? formatDate(r.date) : "—"}</td><td className="py-2.5 pr-4">{r.label}</td>
                          <td className={cn("py-2.5 pr-4 text-right font-semibold", r.points >= 0 ? "text-success" : "text-error")}>{r.points >= 0 ? "+" : ""}{formatNumber(r.points)}</td>
                          <td className="py-2.5 text-right font-semibold">{r.balanceAfter}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-3 sm:hidden">
                  {ledger.map((r) => (
                    <li key={r.id} className="grid grid-cols-2 gap-3 rounded-md border border-line p-3">
                      <Cell label="Date">{r.date ? formatDate(r.date) : "—"}</Cell>
                      <Cell label="Points">{r.points >= 0 ? "+" : ""}{formatNumber(r.points)} (balance {formatNumber(r.balanceAfter)})</Cell>
                      <div className="col-span-2"><Cell label="Activity">{r.label}</Cell></div>
                    </li>
                  ))}
                </ul>
                </>
                )}
                <LoadMore shown={ledger.length} total={totals.ledger}
                  label="points entries" pager={ledgerPager} />
                <p className="mt-4 text-sm text-ink-muted">
                  {!configured
                    ? <>Total check: {ledger.map((r) => r.points).join(" + ")} = <strong className="text-ink">{countLabel(points, "point")}</strong>. </>
                    : ""}
                  Redeem at checkout or ask your server — {countLabel(loyalty.redeemPoints, "point")} = {money(loyalty.redeemValueCents / 100)} off, applied before tax; points cannot pay for gift cards.
                </p>
                <Button size="sm" className="mt-3" loading={busy} onClick={() => void onRedeemQuote()}>
                  {configured
                    ? `Quote ${money(loyalty.redeemValueCents / 100)} redemption (${formatPoints(loyalty.redeemPoints)})`
                    : "Redeem $25 at next checkout"}
                </Button>
                {quoteText && <p role="status" className="mt-3 rounded-md bg-surface/70 px-4 py-3 text-sm font-medium">{quoteText}</p>}
              </Panel>
              <GiftCheck code={giftCode} setCode={setGiftCode} error={giftError} result={giftResult}
                configured={configured} busy={busy} onCheck={() => void checkGift()} />
            </>
            )
          )}

          {tab === "preferences" && (
            <>
            {sectionError("preferences") ?? (
            <>
              <Panel title="Notifications & consent">
                <Toggle label="SMS updates"
                  note={configured
                    ? "SMS offers and updates. Turning this off also stops waitlist texts."
                    : "Booking confirmations, waitlist texts, order-ready alerts."}
                  checked={prefs.consentSms}
                  onChange={(v) => void applyPreferences({ consentSms: v }, `SMS updates turned ${v ? "On" : "Off"}.`)} />
                <Toggle label="Email receipts & confirmations" note="Receipts and booking details by email."
                  checked={emailReceipts}
                  onChange={(v) => void applyPreferences({ emailReceipts: v }, `Email updates turned ${v ? "On" : "Off"}.`)} />
                <Toggle label="Offers & events email" note="Occasional menus and event invites. Off by default; never sold."
                  checked={prefs.consentEmail}
                  onChange={(v) => void applyPreferences({ consentEmail: v }, `Offers email turned ${v ? "On" : "Off"}.`)} />
                <p className="mt-2 flex flex-wrap gap-2 text-sm">
                  <Badge tone={prefs.consentSms ? "success" : "surface"}>SMS consent: {prefs.consentSms ? "On" : "Off"}</Badge>
                  <Badge tone={emailReceipts ? "success" : "surface"}>Email consent: {emailReceipts ? "On" : "Off"}</Badge>
                  <Badge tone={prefs.consentEmail ? "success" : "surface"}>Marketing: {prefs.consentEmail ? "On" : "Off"}</Badge>
                </p>
              </Panel>
              <Panel title="Allergy & seating notes">
                <Field id="allergy-note" label="Allergy note shown to the kitchen" optional hint="We still ask you to confirm with your server on the night.">
                  <TextInput id="allergy-note" autoComplete="off" value={allergy} onChange={(e) => setAllergy(e.target.value)} />
                </Field>
                <Button size="sm" className="mt-4" loading={busy}
                  onClick={() => void applyPreferences({ allergenNotes: allergy }, configured ? "Preferences saved." : "Preferences saved (demo).")}>
                  Save preferences
                </Button>
              </Panel>
            </>
            )}
              <Panel title="Profile" action={!configured ? <SampleBadge /> : undefined}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="profile-firstName" label="First name" required error={profileErrors.firstName}>
                    <TextInput id="profile-firstName" autoComplete="given-name" value={profile.firstName}
                      error={profileErrors.firstName}
                      onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} />
                  </Field>
                  <Field id="profile-lastName" label="Last name" optional error={profileErrors.lastName}>
                    <TextInput id="profile-lastName" autoComplete="family-name" value={profile.lastName}
                      error={profileErrors.lastName}
                      onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} />
                  </Field>
                  <Field id="profile-phone" label="Phone" optional error={profileErrors.phone}
                    hint="Used for booking texts and guest order tracking.">
                    <TextInput id="profile-phone" type="tel" autoComplete="tel" placeholder="+1 555 010 2211"
                      value={profile.phone} error={profileErrors.phone}
                      onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
                  </Field>
                  <Field id="profile-email" label="Email" hint="Email changes need a new verification link — call us and we will help.">
                    <TextInput id="profile-email" type="email" autoComplete="email" value={profile.email} readOnly disabled />
                  </Field>
                </div>
                <Button size="sm" className="mt-4" loading={busy} onClick={() => void saveProfile()}>
                  Save profile
                </Button>
              </Panel>
              <Panel title="Change password">
                <p className="mb-4 text-ink-muted">
                  {configured
                    ? "Changing your password signs you out on every device — you will log in again with the new password."
                    : "Demo only — no real password is checked or saved here."}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <PasswordField id="pw-currentPassword" label="Current password"
                    value={pw.currentPassword} error={pwErrors.currentPassword}
                    autoComplete="current-password" placeholder="Your current password"
                    onChange={(v) => setPw({ ...pw, currentPassword: v })} />
                  <div className="hidden sm:block" aria-hidden />
                  <PasswordField id="pw-newPassword" label="New password"
                    value={pw.newPassword} error={pwErrors.newPassword}
                    autoComplete="new-password" placeholder="At least 8 characters"
                    hint="At least 8 characters, with a letter and a number."
                    onChange={(v) => setPw({ ...pw, newPassword: v })} />
                  <PasswordField id="pw-confirmPassword" label="Confirm new password"
                    value={pw.confirmPassword} error={pwErrors.confirmPassword}
                    autoComplete="new-password" placeholder="Re-enter the new password"
                    onChange={(v) => setPw({ ...pw, confirmPassword: v })} />
                </div>
                <Button size="sm" className="mt-4" loading={busy} onClick={() => void submitChangePassword()}>
                  Change password
                </Button>
              </Panel>
              <section className="rounded-lg border border-error/50 bg-error/5 p-5 sm:p-6" aria-label="Danger zone">
                <h2 className="font-display text-xl font-semibold text-error">Delete account</h2>
                <p className="mt-2 text-ink-muted">Deletes your profile, {countLabel(points, "point")}, saved notes and order history. Upcoming bookings must be cancelled first. This cannot be undone.</p>
                <Button variant="destructive" size="sm" className="mt-4"
                  onClick={() => { setDeleteText(""); setDeletePassword(""); setDeleteError(undefined); setDeleteOpen(true); }}>
                  <Trash2 className="size-4" aria-hidden /> Delete my account
                </Button>
              </section>
            </>
          )}
          </>
          )}
        </div>
      </div>

      {modify && (
        <Modal title={`Modify ${modify.code}`} onClose={() => setModify(null)}>
          <div className="space-y-4">
            <p className="text-ink-muted">{formatDate(modify.date)} · {modify.area}. Changes inside {countLabel(RESTAURANT.cancellationWindowHours, "hour")} need a phone call to {RESTAURANT.phone}{configured ? "." : " — this demo lets you preview the maths."}</p>
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold" id="party-label">Party size</span>
              <div className="flex items-center gap-2" role="group" aria-labelledby="party-label">
                <button aria-label="One fewer guest" className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line hover:border-gold-text"
                  onClick={() => setModify({ ...modify, partySize: Math.max(1, modify.partySize - 1) })}><Minus className="size-4" aria-hidden /></button>
                <span className="min-w-8 text-center font-display text-2xl font-semibold" aria-live="polite">{modify.partySize}</span>
                <button aria-label="One more guest" className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line hover:border-gold-text"
                  onClick={() => setModify({ ...modify, partySize: Math.min(RESTAURANT.maxOnlinePartySize, modify.partySize + 1) })}><Plus className="size-4" aria-hidden /></button>
              </div>
            </div>
            {modify.partySize >= RESTAURANT.maxOnlinePartySize && <p className="text-sm text-warning">Parties over {RESTAURANT.maxOnlinePartySize} go through Private Dining so we can seat you properly.</p>}
            <Field id="modify-time" label="Time">
              <SelectInput id="modify-time" value={modify.timeLabel} onChange={(e) => setModify({ ...modify, timeLabel: e.target.value })}>
                {(TIME_OPTIONS.includes(modify.timeLabel) ? TIME_OPTIONS : [modify.timeLabel, ...TIME_OPTIONS])
                  .map((t) => <option key={t}>{t}</option>)}
              </SelectInput>
            </Field>
            <div className="rounded-md bg-surface/70 p-4 text-sm">
              {configured ? (
                <p>Current deposit: <strong>{depositText(modify)}</strong>. If the change needs a larger deposit, the difference still needs payment and we will tell you the exact amount after saving.</p>
              ) : (
                <>
                  <p>Deposit after change: <strong>{depositFor(modify.partySize, modify.area) ? `${money(depositFor(modify.partySize, modify.area))} pre-authorised (${money(RESTAURANT.depositPerGuest)} × ${modify.partySize})` : "not required"}</strong></p>
                  <p className="mt-1 text-ink-muted">Deposit applies to parties of {RESTAURANT.depositThreshold}+ and the Chef&apos;s Counter. It is a hold, not a charge, and is released when you are seated.</p>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button loading={busy} onClick={() => void saveModify()}>Save changes</Button>
              <Button variant="secondary" onClick={() => setModify(null)}>Keep original</Button>
            </div>
          </div>
        </Modal>
      )}

      {cancel && (() => {
        const demoDeposit = depositFor(cancel.partySize, cancel.area);
        const free = cancel.hoursUntil >= RESTAURANT.cancellationWindowHours;
        const forfeit = free ? 0 : demoDeposit;
        return (
          <Modal title={`Cancel ${cancel.code}?`} onClose={() => setCancel(null)}>
            <div className="space-y-4">
              <p>{formatDate(cancel.date)} · {cancel.timeLabel} · party of {cancel.partySize} · {cancel.area} — about {countLabel(Math.max(0, cancel.hoursUntil), "hour")} from now.</p>
              <div className="rounded-md bg-surface/70 p-4 text-sm">
                <p className="font-semibold">Cancellation maths</p>
                {configured ? (
                  <ul className="mt-2 space-y-1">
                    <li>Deposit held: {cancel.depositCents ? moneyExact(cancel.depositCents / 100) : "$0.00 (none required)"}</li>
                    <li>Free-cancellation deadline: {countLabel(RESTAURANT.cancellationWindowHours, "hour")} before your slot — {free ? "you are inside the free window" : "that deadline has passed"}</li>
                    <li>The exact refund or forfeit is confirmed by the restaurant system when you cancel, and shown to you right after.</li>
                  </ul>
                ) : (
                  <ul className="mt-2 space-y-1">
                    <li>Deposit held: {moneyExact(demoDeposit)}{demoDeposit ? ` (${money(RESTAURANT.depositPerGuest)} × ${countLabel(cancel.partySize, "guest")})` : " (none required)"}</li>
                    <li>Free-cancellation deadline: {countLabel(RESTAURANT.cancellationWindowHours, "hour")} before your slot — {free ? "you are inside the free window" : "that deadline has passed"}</li>
                    <li>Released back to your card: <strong>{moneyExact(demoDeposit - forfeit)}</strong></li>
                    <li>Forfeited: <strong>{moneyExact(forfeit)}</strong></li>
                  </ul>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="destructive" loading={busy} onClick={() => void confirmCancelBooking()}>
                  Yes, cancel booking
                </Button>
                <Button variant="secondary" onClick={() => setCancel(null)}>Keep booking</Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {cancelOrd && (
        <Modal title={`Cancel order ${cancelOrd.code}?`} onClose={() => setCancelOrd(null)}>
          <div className="space-y-4">
            <p>{cancelOrd.type} · {moneyExact(cancelOrd.total)} · {cancelOrd.items.map((i) => `${i.name || "Item"} ×${i.qty}`).join(", ")}</p>
            <p className="text-ink-muted">Only orders the kitchen has not started can be cancelled. Any card payment, gift-card amount and points are restored.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" loading={busy} onClick={() => void confirmCancelOrder()}>
                Yes, cancel order
              </Button>
              <Button variant="secondary" onClick={() => setCancelOrd(null)}>Keep order</Button>
            </div>
          </div>
        </Modal>
      )}

      {deleteOpen && (
        <Modal title="Delete your account?" onClose={() => setDeleteOpen(false)}>
          <div className="space-y-4">
            <p className="text-ink-muted">This permanently deletes your profile, {countLabel(points, "loyalty point", "loyalty points")} and order history. Type <strong className="text-ink">DELETE</strong> to confirm{configured ? " and enter your password" : ""}.</p>
            <Field id="delete-confirm" label="Type DELETE to confirm" required
              error={deleteText && deleteText !== "DELETE" ? "Type DELETE exactly (all capitals) to enable the button." : undefined}>
              <TextInput id="delete-confirm" autoComplete="off" placeholder="DELETE" value={deleteText}
                error={deleteText && deleteText !== "DELETE" ? "x" : undefined}
                onChange={(e) => setDeleteText(e.target.value)} />
            </Field>
            {configured && (
              <PasswordField id="delete-password" label="Your password" value={deletePassword}
                error={deleteError} autoComplete="current-password"
                placeholder="Confirm it is really you" onChange={setDeletePassword} />
            )}
            {!configured && deleteError && <p role="alert" className="text-sm font-medium text-error">{deleteError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" loading={busy} disabled={deleteText !== "DELETE"}
                onClick={() => void confirmDelete()}>
                Permanently delete
              </Button>
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>Keep my account</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function GiftCheck({ code, setCode, error, result, configured, busy, onCheck }: {
  code: string; setCode: (v: string) => void; error?: string; result: string | null;
  configured: boolean; busy: boolean; onCheck: () => void;
}) {
  return (
    <Panel title="Check a gift card balance">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field id="gift-code" label="Gift card code" error={error}
            hint={configured ? undefined : "Sample: EO-GIFT-2500"}>
            <TextInput id="gift-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go" placeholder="EO-GIFT-0000" value={code} error={error}
              onChange={(e) => setCode(e.target.value)} />
          </Field>
        </div>
        <Button size="sm" variant="secondary" loading={busy} onClick={onCheck}><Gift className="size-4" aria-hidden /> Check balance</Button>
      </div>
      {result && <p role="status" className="mt-3 rounded-md bg-surface/70 px-4 py-3 text-sm font-medium">{result}</p>}
    </Panel>
  );
}
