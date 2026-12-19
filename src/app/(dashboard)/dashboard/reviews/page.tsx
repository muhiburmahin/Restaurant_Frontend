"use client";
import { MessageSquare, Pin } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextArea } from "@/components/ui/field";
import { Badge, EmptyState, Stars } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Bars, FilterTabs, Panel, StatCard, StatusBadge } from "@/features/admin/shared";
import {
  fetchReviewStats, fetchReviews, moderateReview, pinReview,
  replyToReview, updateReviewRecovery, type ReviewRow,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";
import { countLabel, formatDate, formatNumber, formatPercent, formatRating } from "@/lib/format";

type Tab = "pending" | "published" | "flagged" | "needs-reply";
const REJECT_REASONS = [
  "Spam or promotional link", "Abusive or hateful language",
  "Contains personal information", "Not about this restaurant",
  "Duplicate submission",
] as const;
type RejectReason = (typeof REJECT_REASONS)[number];
const isRejectReason = (v: string): v is RejectReason =>
  REJECT_REASONS.some((reason) => reason === v);

export default function AdminReviewsPage() {
  const { toast } = useToast();
  const reviewsRes = useAdminResource(fetchReviews);
  const statsRes = useAdminResource(fetchReviewStats);
  const [tab, setTab] = useState<Tab>("pending");
  const [moderate, setModerate] = useState<{ review: ReviewRow; action: "reject" | "hide" } | null>(null);
  const [reason, setReason] = useState<RejectReason | "">("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [replyError, setReplyError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const reviews = reviewsRes.data?.items ?? [];
  const reviewsPager = useLoadMore({
    items: reviews, total: reviewsRes.data?.meta.total ?? reviews.length,
    enabled: !reviewsRes.isSample && reviewsRes.data !== null,
    fetchPage: async (page) => {
      const r = await fetchReviews(page);
      return { items: r.data.items, total: r.data.meta.total };
    },
    getId: (r) => r.id,
    onAppend: (items, total, page) => reviewsRes.setData((list) => ({
      ...list, items, meta: { ...list.meta, total, page },
    })),
  });
  const stats = statsRes.data;
  const dist = stats?.distribution ?? [];
  const total = stats?.totalPublished ?? 0;
  const average = stats?.averageRating ?? 0;
  const pinned = reviews.filter((r) => r.pinned && r.status === "published");
  const maxPinned = stats?.maxPinned ?? 3;
  const needsReply = reviews.filter((r) => r.status === "published" && !r.reply && r.rating <= 4);
  const counts: Record<Tab, number> = {
    pending: stats?.byStatus.PENDING ?? reviews.filter((r) => r.status === "pending").length,
    published: stats?.byStatus.PUBLISHED ?? reviews.filter((r) => r.status === "published").length,
    flagged: stats?.byStatus.FLAGGED ?? reviews.filter((r) => r.status === "flagged").length,
    "needs-reply": needsReply.length,
  };
  const shown = useMemo(() => tab === "needs-reply" ? needsReply
    : reviews.filter((r) => r.status === tab), [reviews, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  function replace(row: ReviewRow): void {
    reviewsRes.setData((list) => ({
      ...list,
      items: list.items.map((x) => (x.id === row.id ? row : x)),
    }));
  }

  async function guard(id: string, run: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(id);
    try {
      await run();
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  function approve(r: ReviewRow): void {
    void guard(r.id, async () => {
      const res = await moderateReview(r, "approve", {
        ...r, status: "published", rawStatus: "PUBLISHED",
      });
      replace(res.data);
      statsRes.reload();
      toast(`Review by ${r.author} published.`);
    });
  }

  function doModerate(): void {
    if (!moderate) return;
    if (!reason) {
      setReasonError("Choose a reason — it is logged for the moderation audit. A low rating alone is never a valid reason.");
      document.getElementById("moderation-reason")?.focus(); return;
    }
    const { review, action } = moderate;
    void guard(review.id, async () => {
      const res = await moderateReview(review, action, {
        ...review, status: "hidden",
        rawStatus: action === "reject" ? "REJECTED" : "HIDDEN", pinned: false,
      }, reason);
      replace(res.data);
      statsRes.reload();
      toast(`${action === "reject" ? "Rejected" : "Hidden"}: review by ${review.author} (${reason}).`);
      setModerate(null); setReason(""); setReasonError(undefined);
    });
  }

  function togglePin(r: ReviewRow): void {
    if (!r.pinned && pinned.length >= maxPinned) {
      toast(`Homepage already shows the maximum ${maxPinned} pinned reviews (${pinned.map((p) => p.author).join(", ")}). Unpin one before pinning ${r.author}.`, "error");
      return;
    }
    void guard(r.id, async () => {
      const res = await pinReview(r, !r.pinned, { ...r, pinned: !r.pinned });
      replace(res.data);
      statsRes.reload();
      toast(r.pinned ? `${r.author}'s review unpinned from the homepage.` : `${r.author}'s review pinned to the homepage (${pinned.length + 1}/${maxPinned}).`);
    });
  }

  function sendReply(r: ReviewRow) {
    const text = (replyDraft[r.id] ?? "").trim();
    if (text.length < 10) {
      setReplyError({ ...replyError, [r.id]: "Write a real reply — at least 10 characters, thank them and address the point." });
      document.getElementById(`reply-${r.id}`)?.focus(); return;
    }
    void guard(r.id, async () => {
      const res = await replyToReview(r, text, { ...r, reply: text });
      replace(res.data);
      setReplyError({ ...replyError, [r.id]: "" });
      toast(`Reply posted under ${r.author}'s review.`);
      // Low-star recovery: record the recovery note server-side so the
      // follow-up task is tracked (and the guest is contacted when
      // they consented). A recovery failure is surfaced, not hidden.
      if (r.rating <= 3 && !res.isSample) {
        try {
          const rec = await updateReviewRecovery(res.data, { recoveryNote: text }, res.data);
          replace(rec.data);
        } catch (e) {
          toast(`Reply posted, but the recovery note failed: ${apiErrorMessage(e)}`, "error");
        }
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Reviews" title="Reviews & moderation"
        line="Approve, reply and pin — with counts and the average recomputed live." />
      <SampleRow show={reviewsRes.isSample || statsRes.isSample} />

      <section aria-label="Review ethics" className="rounded-lg border border-gold-text/50 bg-surface/70 p-5">
        <h2 className="font-display text-xl font-semibold">Our review ethics</h2>
        <p className="mt-1.5 text-[15px]">
          We never remove or hide a review for being negative — a low rating is <strong>not</strong> a moderation reason.
          Only spam, abuse, personal information or off-topic content is rejected, always with a logged reason.
          Low-star reviews get a reply and a recovery task instead.
        </p>
      </section>

      {statsRes.data === null && statsRes.error ? (
        <AdminError title="Review stats" message={statsRes.error} onRetry={statsRes.reload} />
      ) : statsRes.data === null ? (
        <AdminSkeleton title="Review stats" rows={3} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <div className="grid grid-cols-2 gap-4">
            <StatCard label="Average rating" value={total ? formatRating(average) : "—"} note={total ? `Across ${countLabel(total, "published review")}` : "No published reviews yet"} tone="good" />
            <StatCard label="Total reviews" value={formatNumber(total)} note="Published across all channels" />
            <StatCard label="Pinned to homepage" value={`${stats?.pinnedCount ?? pinned.length}/${maxPinned}`} note={pinned.map((p) => p.author).join(", ") || "None pinned"} />
            <StatCard label="Needs reply" value={String(needsReply.length)} note="Published, ≤4 stars, no reply yet" tone={needsReply.length ? "warn" : "good"} />
          </div>
          <Panel title="Rating distribution">
            <Bars rows={dist.map((d) => ({ label: countLabel(d.stars, "star"), value: d.count, note: formatPercent(total ? (d.count / total) * 100 : 0, 0) }))} />
            <p className="mt-3 text-sm text-ink-muted">
              Check: {dist.map((d) => formatNumber(d.count)).join(" + ")} = {countLabel(total, "review")} ·
              weighted average {average.toFixed(2)} → shown as {formatRating(average)}.
            </p>
          </Panel>
        </div>
      )}

      <FilterTabs label="Review queues" value={tab} onChange={setTab} tabs={[
        { id: "pending", label: "Pending", count: counts.pending },
        { id: "published", label: "Published", count: counts.published },
        { id: "flagged", label: "Flagged", count: counts.flagged },
        { id: "needs-reply", label: "Needs reply", count: counts["needs-reply"] },
      ]} />

      {reviewsRes.data === null && reviewsRes.error ? (
        <AdminError message={reviewsRes.error} onRetry={reviewsRes.reload} />
      ) : reviewsRes.data === null ? (
        <AdminSkeleton rows={5} />
      ) : (
        <Panel title={`${tab === "needs-reply" ? "Needs reply" : tab[0].toUpperCase() + tab.slice(1)} reviews (${shown.length})`}>
          {shown.length === 0 ? (
            <EmptyState icon={<MessageSquare className="size-8" aria-hidden />} title="Queue clear"
              line="Nothing waiting here. New reviews arrive as Pending; low-star published reviews land in Needs reply." />
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((r) => (
                <li key={r.id} className="space-y-3 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {r.author} <Stars rating={r.rating} label={`${formatRating(r.rating)} out of 5 stars`} />
                        {r.pinned && <Badge tone="gold"><Pin className="size-3.5" aria-hidden /> Pinned</Badge>}
                        {r.verifiedBooking && <Badge tone="success">Verified booking</Badge>}
                        {r.dishTag && <Badge>{r.dishTag}</Badge>}
                      </p>
                      <p className="mt-0.5 text-sm text-ink-muted">{r.source} · {r.date ? formatDate(r.date) : ""}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                  <blockquote className="max-w-3xl text-[15px]">“{r.text}”</blockquote>
                  {r.reply && (
                    <div className="max-w-3xl rounded-md bg-surface/70 px-4 py-3 text-sm">
                      <p className="font-semibold">Ember &amp; Oak replied:</p><p className="mt-0.5">{r.reply}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {(r.status === "pending" || r.status === "flagged") && (
                      <Button size="sm" disabled={busy !== null} onClick={() => approve(r)}>Approve &amp; publish</Button>
                    )}
                    {(r.status === "pending" || r.status === "flagged") && (
                      <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => { setModerate({ review: r, action: "reject" }); setReason(""); setReasonError(undefined); }}>
                        Reject with reason
                      </Button>
                    )}
                    {r.status === "published" && (
                      <>
                        <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => togglePin(r)}>
                          <Pin className="size-4" aria-hidden /> {r.pinned ? "Unpin" : "Pin to homepage"}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => { setModerate({ review: r, action: "hide" }); setReason(""); setReasonError(undefined); }}>
                          Hide with reason
                        </Button>
                      </>
                    )}
                  </div>

                  {r.status === "published" && !r.reply && (
                    <div className="max-w-3xl space-y-2">
                      <Field id={`reply-${r.id}`} label={`Reply to ${r.author}`} error={replyError[r.id] || undefined}
                        hint={r.rating <= 3 ? "Low-star recovery: apologise, name the fix, invite them back directly." : undefined}>
                        <TextArea id={`reply-${r.id}`} value={replyDraft[r.id] ?? ""} error={replyError[r.id] || undefined}
                          placeholder="Thank you for…"
                          onChange={(e) => setReplyDraft({ ...replyDraft, [r.id]: e.target.value })} />
                      </Field>
                      <Button size="sm" disabled={busy !== null} onClick={() => sendReply(r)}>Post reply</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <LoadMore shown={reviews.length} total={reviewsRes.data.meta.total}
            label="reviews" pager={reviewsPager} />
        </Panel>
      )}

      {moderate && (
        <Modal title={`${moderate.action === "reject" ? "Reject" : "Hide"} review by ${moderate.review.author}?`} onClose={() => setModerate(null)}>
          <div className="space-y-4">
            <blockquote className="rounded-md bg-surface/70 px-4 py-3 text-sm">“{moderate.review.text}” — {formatRating(moderate.review.rating)}★</blockquote>
            <p className="text-sm text-ink-muted">A low rating is never a valid reason. Pick the policy reason; it is logged in the moderation audit.</p>
            <Field id="moderation-reason" label="Reason (required)" required error={reasonError}>
              <SelectInput id="moderation-reason" value={reason} error={reasonError}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "" || isRejectReason(value)) setReason(value);
                }}>
                <option value="">Choose a reason…</option>
                {REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}
              </SelectInput>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={busy !== null} onClick={doModerate}>
                {moderate.action === "reject" ? "Reject review" : "Hide review"}
              </Button>
              <Button variant="secondary" onClick={() => setModerate(null)}>Keep review</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
