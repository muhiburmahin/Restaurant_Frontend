"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { Panel } from "@/features/admin/shared";
import {
  ageLabel, fetchNotificationLogs, retryNotificationLog,
  type NotificationLog,
} from "@/features/dashboard/admin-api";
import {
  AdminError, AdminSkeleton, SampleRow, TruncationNote, useAdminResource,
} from "@/features/dashboard/admin-ui";
import { apiErrorMessage } from "@/lib/api/client";
import { lookup } from "@/features/operations/api";

type NotificationStatus =
  | "SENT" | "QUEUED" | "FAILED" | "STUBBED" | "SKIPPED_NO_CONSENT";
const TONES: Record<
  NotificationStatus, "success" | "warning" | "error" | "info" | "surface"
> = {
  SENT: "success", QUEUED: "info", FAILED: "error",
  STUBBED: "warning", SKIPPED_NO_CONSENT: "surface",
};

/** Notification delivery log (admin/notifications/logs) with FAILED retry. */
export default function NotificationLogPanel() {
  const { toast } = useToast();
  const logs = useAdminResource(() => fetchNotificationLogs());
  const [busy, setBusy] = useState<string | null>(null);

  if (logs.data === null && logs.error) {
    return <AdminError title="Notification log" message={logs.error} onRetry={logs.reload} />;
  }
  if (logs.data === null) return <AdminSkeleton title="Notification log" rows={2} />;

  const rows = logs.data.items.slice(0, 8);
  const failed = logs.data.items.filter((l) => l.status === "FAILED").length;

  async function retry(log: NotificationLog): Promise<void> {
    if (busy) return;
    setBusy(log.id);
    try {
      const res = await retryNotificationLog(log);
      logs.setData((list) => ({
        ...list,
        items: list.items.map((x) =>
          x.id === log.id ? { ...x, status: res.data.status, error: null } : x),
      }));
      toast(`Retry queued for ${log.toAddress} (${log.templateKey}).`);
    } catch (e) {
      toast(apiErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title={`Notification log${failed ? ` (${failed} failed)` : ""}`}>
      <SampleRow show={logs.isSample} />
      {rows.length === 0 ? (
        <p className="py-3 text-[15px] text-ink-muted">
          No guest messages sent yet — confirmations, reminders and quote emails land here.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((log) => (
            <li key={log.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[15px]">
                  <strong>{log.channel}</strong> · {log.templateKey} · {log.toAddress}
                </p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {ageLabel(log.createdAt)}
                  {log.subject ? ` · ${log.subject}` : ""}
                  {log.error ? ` · ${log.error}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge tone={lookup(TONES, log.status) ?? "surface"}>{log.status}</Badge>
                {log.status === "FAILED" && (
                  <Button size="sm" variant="secondary" disabled={busy !== null}
                    onClick={() => void retry(log)}>Retry</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <TruncationNote shown={rows.length} total={logs.data.meta.total}
        hint="only the most recent sends are shown here." />
    </Panel>
  );
}
