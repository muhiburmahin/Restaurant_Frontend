import {
  adminGet, adminList, adminListPage, adminMutate, adminPath, arr, bool,
  cents, dateOnly, listExports, listTotal, lookup, num, rec, settle, str,
  titleEnum, toCents, withQuery,
  type ExportJobView, type Rec,
} from "./api";

/**
 * Finance wiring: /admin/payments (+refund), /admin/refunds,
 * /admin/gift-cards (+transactions; issue/adjust/disable/config/designs
 * exist on the backend but the finance UI offers no such controls, so
 * they are not called — see loadFinance notes), /admin/loyalty
 * config/members, tax/fees via /admin/restaurant-config/{tax,fees,
 * locations/:id/settings}, /admin/exports, and the gift-cards report
 * for sold/redeemed totals.
 */

export interface PaymentView {
  id: string; code: string; order: string; guest: string;
  amount: number; method: string; status: string; date: string;
}
export interface AttemptView {
  id: string; payment: string; paymentId: string; order: string;
  amount: number; method: string; status: string; detail: string; date: string;
}
export interface GiftCardView {
  id: string; code: string; balance: number; issued: number;
  status: string; holder: string;
}
export interface GiftTxnView {
  id: string; date: string; card: string; kind: string; amount: number; note: string;
}
export interface LoyaltyMemberView {
  id: string; userId: string; name: string; visits: number;
  lastVisit: string; loyaltyPoints: number; tier: string;
}
export interface LoyaltyTxnView {
  id: string; date: string; member: string; kind: string; points: number; note: string;
}

type BackendPaymentStatus =
  | "PAID" | "UNPAID" | "PENDING" | "PAY_AT_PICKUP" | "DEPOSIT_HELD"
  | "DEPOSIT_FORFEITED" | "REFUNDED" | "PARTIALLY_REFUNDED" | "FAILED";
const PAYMENT_STATUS: Record<BackendPaymentStatus, string> = {
  PAID: "Paid", UNPAID: "Waiting", PENDING: "Waiting",
  PAY_AT_PICKUP: "Pay at pickup", DEPOSIT_HELD: "Waiting",
  DEPOSIT_FORFEITED: "Forfeited", REFUNDED: "Refunded",
  PARTIALLY_REFUNDED: "Partially refunded", FAILED: "Rejected",
};

export function paymentOrderLabel(p: Rec): string {
  const purpose = str(p.purpose);
  const ref = str(p.orderId) || str(p.reservationId) || str(p.giftCardId)
    || str(p.eventBookingId) || str(p.enquiryId);
  const label = titleEnum(purpose);
  return ref ? `${label} · ${ref.slice(0, 8)}` : label;
}

export function mapPayment(raw: unknown): PaymentView {
  const p = rec(raw);
  return {
    id: str(p.id),
    code: str(p.providerRef) || str(p.id).slice(0, 12) || "—",
    order: paymentOrderLabel(p),
    // Admin payment rows carry no guest identity.
    guest: "—",
    amount: cents(p.amountCents),
    method: titleEnum(p.provider),
    status: lookup(PAYMENT_STATUS, str(p.status)) ?? titleEnum(p.status),
    date: dateOnly(p.createdAt),
  };
}

/** Attempts tab = payment attempts + refunds, newest first. */
export function mapAttempts(paymentsRaw: unknown[], refundsRaw: unknown[]): AttemptView[] {
  const attempts: AttemptView[] = [];
  for (const raw of paymentsRaw) {
    const p = rec(raw);
    for (const aRaw of arr(p.attempts)) {
      const a = rec(aRaw);
      const status = str(a.status);
      attempts.push({
        id: str(a.id),
        payment: str(p.providerRef) || str(p.id).slice(0, 12),
        paymentId: str(p.id),
        order: paymentOrderLabel(p),
        amount: cents(p.amountCents),
        method: titleEnum(p.provider),
        status: status === "SUCCEEDED" && str(p.status) === "PAID" ? "Paid"
          : status === "FAILED" || status === "CANCELLED" ? "Rejected"
          : lookup(PAYMENT_STATUS, str(p.status)) ?? titleEnum(status),
        detail: str(a.failureMessage)
          || (status === "SUCCEEDED" ? "Authorised and captured." : titleEnum(status)),
        date: dateOnly(a.createdAt || p.createdAt),
      });
    }
  }
  for (const raw of refundsRaw) {
    const r = rec(raw);
    attempts.push({
      id: str(r.id),
      payment: str(r.providerRef) || "—",
      paymentId: str(r.paymentId),
      order: r.orderId ? `Order · ${str(r.orderId).slice(0, 8)}` : "Refund",
      amount: cents(r.amountCents),
      method: "Refund",
      status: str(r.status) === "SUCCEEDED" ? "Refunded" : titleEnum(r.status),
      detail: str(r.reason) || "Refund issued.",
      date: dateOnly(r.createdAt),
    });
  }
  return attempts.sort((a, b) => b.date.localeCompare(a.date));
}

type BackendGiftCardStatus =
  | "ACTIVE" | "PARTIALLY_REDEEMED" | "FULLY_REDEEMED" | "DISABLED";
const GIFT_STATUS: Record<BackendGiftCardStatus, string> = {
  ACTIVE: "Live", PARTIALLY_REDEEMED: "Live",
  FULLY_REDEEMED: "Completed", DISABLED: "Disabled",
};

export function mapGiftCard(raw: unknown): GiftCardView {
  const g = rec(raw);
  return {
    id: str(g.id),
    code: str(g.code) || "—",
    balance: cents(g.balanceCents),
    issued: cents(g.initialAmountCents),
    status: lookup(GIFT_STATUS, str(g.status)) ?? titleEnum(g.status),
    holder: str(g.recipientName) || str(g.recipientEmail) || "Unregistered",
  };
}

type BackendGiftTxnType = "ISSUE" | "REDEEM" | "REFUND" | "ADJUSTMENT";
const GIFT_TXN_KIND: Record<BackendGiftTxnType, string> = {
  ISSUE: "Sold", REDEEM: "Redeemed", REFUND: "Refunded", ADJUSTMENT: "Adjusted",
};

export function mapGiftTxn(raw: unknown, cardCode: string): GiftTxnView {
  const t = rec(raw);
  return {
    id: str(t.id),
    date: dateOnly(t.createdAt),
    card: cardCode,
    kind: lookup(GIFT_TXN_KIND, str(t.type)) ?? titleEnum(t.type),
    amount: cents(t.amountCents),
    note: str(t.note) || (t.orderId ? `Against order ${str(t.orderId).slice(0, 8)}` : "—"),
  };
}

export function mapLoyaltyMember(raw: unknown): LoyaltyMemberView {
  const m = rec(raw);
  const user = rec(m.user);
  const name = [str(user.firstName), str(user.lastName)].filter(Boolean).join(" ")
    || str(user.email) || "Member";
  return {
    id: str(m.id) || str(m.userId),
    userId: str(m.userId),
    name,
    visits: 0,
    lastVisit: dateOnly(m.updatedAt || m.createdAt),
    loyaltyPoints: num(m.pointsBalance),
    tier: titleEnum(m.tier),
  };
}

type BackendLoyaltyTxnType =
  | "WELCOME" | "EARN_ORDER" | "EARN_RESERVATION" | "EARN_EVENT"
  | "REDEEM" | "BIRTHDAY" | "ADMIN_ADJUST" | "EXPIRE";
const LOYALTY_KIND: Record<BackendLoyaltyTxnType, string> = {
  WELCOME: "Earned", EARN_ORDER: "Earned", EARN_RESERVATION: "Earned",
  EARN_EVENT: "Earned", REDEEM: "Redeemed", BIRTHDAY: "Earned",
  ADMIN_ADJUST: "Adjusted", EXPIRE: "Expired",
};

export function mapLoyaltyTxn(raw: unknown, member: string): LoyaltyTxnView {
  const t = rec(raw);
  return {
    id: str(t.id),
    date: dateOnly(t.createdAt),
    member,
    kind: lookup(LOYALTY_KIND, str(t.type)) ?? titleEnum(t.type),
    points: num(t.points),
    note: str(t.reason) || titleEnum(t.type),
  };
}

export interface TaxFeesState {
  taxId: string | null;
  locationId: string | null;
  locationSettingsVersion: number | null;
  serviceFeeId: string | null;
  taxRate: string;
  deliveryFee: string;
  serviceCharge: string;
}

export interface FinanceData {
  payments: PaymentView[];
  attempts: AttemptView[];
  giftCards: GiftCardView[];
  giftTxns: GiftTxnView[];
  giftSold: number;
  giftRedeemed: number;
  giftOutstanding: number;
  loyaltyMembers: LoyaltyMemberView[];
  loyaltyTxns: LoyaltyTxnView[];
  loyalty: { opening: number; earned: number; redeemed: number; expired: number };
  taxFees: TaxFeesState | null;
  jobs: ExportJobView[];
  /** Backend totals for the capped (limit=100) lists above. */
  totals: {
    payments: number; refunds: number; giftCards: number;
    loyaltyMembers: number; jobs: number;
  };
  /** Ledger slices are bounded (first 20 cards/members, 50 rows/card);
   *  true when that bound actually cut rows off. */
  giftLedgerTruncated: boolean;
  loyaltyLedgerTruncated: boolean;
  errors: string[];
}

export async function loadFinance(): Promise<FinanceData> {
  const { data, errors } = await settle({
    Payments: () => adminListPage(adminPath("/payments")),
    Refunds: () => adminListPage(adminPath("/refunds")),
    "Gift cards": () => adminGet<Rec>(withQuery(adminPath("/gift-cards"), { page: 1, limit: 100 }), {}),
    "Gift-card report": () => adminGet<Rec>(
      withQuery(adminPath("/reports/gift-cards"), { range: "90d" }), {}),
    "Loyalty members": () => adminListPage(adminPath("/loyalty/members")),
    "Loyalty config": () => adminGet<Rec>(adminPath("/loyalty/config"), {}),
    Tax: () => adminList(adminPath("/restaurant-config/tax")),
    Fees: () => adminList(adminPath("/restaurant-config/fees")),
    Locations: () => adminList(adminPath("/restaurant-config/locations")),
    Exports: () => listExports(),
  });

  const paymentsRaw = data.Payments?.items ?? [];
  const refundsRaw = data.Refunds?.items ?? [];
  const giftList = rec(data["Gift cards"]);
  const giftCards = arr(giftList.items).map(mapGiftCard);
  const giftCardsTotal = listTotal(giftList);
  const giftReport = rec(data["Gift-card report"]);
  const members = (data["Loyalty members"]?.items ?? []).map(mapLoyaltyMember);

  // Ledger rows live per card / per member; fetch a bounded slice.
  let giftLedgerTruncated = giftCardsTotal > 20;
  const giftTxnJobs = giftCards.slice(0, 20).map(async (card) => {
    const page = await adminListPage(
      adminPath(`/gift-cards/${encodeURIComponent(card.id)}/transactions`), 50);
    if (page.total > page.items.length) giftLedgerTruncated = true;
    return page.items.map((r) => mapGiftTxn(r, card.code));
  });
  const loyaltyTxnJobs = members.slice(0, 20).map(async (member) => {
    const detail = await adminGet<Rec>(
      adminPath(`/loyalty/members/${encodeURIComponent(member.userId)}`), {});
    return arr(detail.transactions).map((r) => mapLoyaltyTxn(r, member.name));
  });
  const [giftTxnResults, loyaltyTxnResults] = await Promise.all([
    Promise.allSettled(giftTxnJobs),
    Promise.allSettled(loyaltyTxnJobs),
  ]);
  const giftTxns = giftTxnResults
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort((a, b) => b.date.localeCompare(a.date));
  const loyaltyTxns = loyaltyTxnResults
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort((a, b) => b.date.localeCompare(a.date));
  if (giftTxnResults.some((r) => r.status === "rejected")) {
    errors.push("Gift-card ledger: some card histories could not be loaded.");
  }
  if (loyaltyTxnResults.some((r) => r.status === "rejected")) {
    errors.push("Loyalty ledger: some member histories could not be loaded.");
  }

  const earned = loyaltyTxns.filter((t) => t.points > 0).reduce((s, t) => s + t.points, 0);
  const redeemed = -loyaltyTxns.filter((t) => t.kind === "Redeemed").reduce((s, t) => s + t.points, 0);
  const expired = -loyaltyTxns.filter((t) => t.kind === "Expired").reduce((s, t) => s + t.points, 0);
  const closing = members.reduce((s, m) => s + m.loyaltyPoints, 0);
  const net = loyaltyTxns.reduce((s, t) => s + t.points, 0);

  // Tax & fees form state.
  let taxFees: TaxFeesState | null = null;
  const taxRow = (data.Tax ?? []).find((t) => bool(t.isActive)) ?? (data.Tax ?? [])[0];
  const fees = data.Fees ?? [];
  const serviceFee = fees.find((f) => str(f.key) === "service-charge")
    ?? fees.find((f) => str(f.type) === "PERCENT");
  const deliveryFeeRow = fees.find((f) => str(f.key).includes("delivery"));
  const location = (data.Locations ?? []).find((l) => bool(l.isFlagship)) ?? (data.Locations ?? [])[0];
  let deliveryFee = deliveryFeeRow ? cents(deliveryFeeRow.amountCents) : 0;
  let version: number | null = null;
  if (location) {
    try {
      const settings = await adminGet<Rec>(
        adminPath(`/restaurant-config/locations/${encodeURIComponent(str(location.id))}/settings`), {});
      if (settings.deliveryFeeCents !== undefined) deliveryFee = cents(settings.deliveryFeeCents);
      version = settings.version === undefined ? null : num(settings.version);
    } catch (e) {
      errors.push(`Location settings: ${e instanceof Error ? e.message : "failed to load"}`);
    }
  }
  taxFees = {
    taxId: taxRow ? str(taxRow.id) : null,
    locationId: location ? str(location.id) : null,
    locationSettingsVersion: version,
    serviceFeeId: serviceFee ? str(serviceFee.id) : null,
    taxRate: taxRow ? String(num(taxRow.rateMilliPercent) / 1000) : "0",
    deliveryFee: deliveryFee.toFixed(2),
    serviceCharge: serviceFee ? String(num(serviceFee.percentMilli) / 1000) : "0",
  };

  return {
    payments: paymentsRaw.map(mapPayment),
    attempts: mapAttempts(paymentsRaw, refundsRaw),
    giftCards,
    giftTxns,
    giftSold: cents(giftReport.soldCents),
    giftRedeemed: cents(giftReport.redeemedCents),
    giftOutstanding: giftList.outstandingLiabilityCents !== undefined
      ? cents(giftList.outstandingLiabilityCents)
      : cents(giftReport.outstandingLiabilityCents),
    loyaltyMembers: members,
    loyaltyTxns,
    // Opening is the residual so the ledger reconciles to member balances.
    loyalty: { opening: closing - net, earned, redeemed, expired },
    taxFees,
    jobs: data.Exports?.items ?? [],
    totals: {
      payments: data.Payments?.total ?? paymentsRaw.length,
      refunds: data.Refunds?.total ?? refundsRaw.length,
      giftCards: giftCardsTotal,
      loyaltyMembers: data["Loyalty members"]?.total ?? members.length,
      jobs: data.Exports?.total ?? (data.Exports?.items.length ?? 0),
    },
    giftLedgerTruncated,
    loyaltyLedgerTruncated: (data["Loyalty members"]?.total ?? members.length) > 20,
    errors,
  };
}

/* ------------------------- load-more page fetchers ------------------------ */
/* Same endpoints/params as loadFinance page 1, only ?page changes.
   Refunds stay merged into the attempts ledger (derived view), and
   per-card/per-member ledgers stay bounded slices — see loadFinance. */

export async function fetchPaymentsPage(page: number) {
  const r = await adminListPage(adminPath("/payments"), 100, page);
  return { items: r.items.map(mapPayment), total: r.total };
}
export async function fetchGiftCardsPage(page: number) {
  const data = await adminGet<Rec>(
    withQuery(adminPath("/gift-cards"), { page, limit: 100 }), {});
  const items = arr(rec(data).items).map(mapGiftCard);
  return { items, total: listTotal(data) };
}
export async function fetchLoyaltyMembersPage(page: number) {
  const r = await adminListPage(adminPath("/loyalty/members"), 100, page);
  return { items: r.items.map(mapLoyaltyMember), total: r.total };
}
export const fetchExportJobsPage = (page: number) => listExports(page);

export async function refundPayment(
  paymentId: string, amountDollars: number, reason: string,
): Promise<Rec> {
  return adminMutate("POST", adminPath(`/payments/${encodeURIComponent(paymentId)}/refund`), {
    amountCents: toCents(amountDollars),
    reason: reason.trim(),
  });
}

export async function saveTaxFees(
  state: TaxFeesState,
  form: { taxRate: number; deliveryFee: number; serviceCharge: number },
): Promise<TaxFeesState> {
  const next = { ...state };
  const rateMilliPercent = Math.round(form.taxRate * 1000);
  if (state.taxId) {
    await adminMutate("PATCH", adminPath(`/restaurant-config/tax/${encodeURIComponent(state.taxId)}`),
      { rateMilliPercent });
  } else {
    const created = await adminMutate("POST", adminPath("/restaurant-config/tax"), {
      name: "Sales tax", rateMilliPercent, isActive: true,
      ...(state.locationId ? { locationId: state.locationId } : {}),
    });
    next.taxId = str(created.id) || null;
  }
  if (state.locationId) {
    const settings = await adminMutate(
      "PUT",
      adminPath(`/restaurant-config/locations/${encodeURIComponent(state.locationId)}/settings`),
      {
        deliveryFeeCents: toCents(form.deliveryFee),
        ...(state.locationSettingsVersion !== null
          ? { version: state.locationSettingsVersion } : {}),
      },
    );
    if (settings.version !== undefined) next.locationSettingsVersion = num(settings.version);
  }
  const percentMilli = Math.round(form.serviceCharge * 1000);
  if (state.serviceFeeId) {
    await adminMutate("PATCH", adminPath(`/restaurant-config/fees/${encodeURIComponent(state.serviceFeeId)}`),
      { type: "PERCENT", percentMilli });
  } else if (percentMilli > 0) {
    const created = await adminMutate("POST", adminPath("/restaurant-config/fees"), {
      key: "service-charge", name: "Service charge", type: "PERCENT",
      percentMilli, isActive: true,
      ...(state.locationId ? { locationId: state.locationId } : {}),
    });
    next.serviceFeeId = str(created.id) || null;
  }
  return next;
}
