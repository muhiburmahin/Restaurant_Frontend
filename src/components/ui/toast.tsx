"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type ToastKind = "success" | "error";
interface Toast { id: number; kind: ToastKind; message: string }
export interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
}
const ToastCtx = createContext<ToastContextValue>({ toast: () => {} });
export const useToast = (): ToastContextValue => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  // Persistent live regions, always in the DOM: a region inserted together
  // with its first message is announced unreliably by screen readers, so
  // announcements go through these sr-only regions (polite for success,
  // assertive for errors) instead of a role on the visual toast itself.
  const [announcement, setAnnouncement] = useState<{ polite: string; assertive: string }>(
    { polite: "", assertive: "" },
  );
  const idRef = useRef(0);
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (announceTimer.current) clearTimeout(announceTimer.current);
  }, []);
  const toast = useCallback((message: string, kind: ToastKind = "success") => {
    const id = ++idRef.current;
    setToasts((t) => [...t.slice(-2), { id, kind, message }]);
    // Clear first, then set on a tick, so repeating the same message is
    // still announced as a change.
    const channel = kind === "error" ? "assertive" : "polite";
    setAnnouncement((a) => ({ ...a, [channel]: "" }));
    if (announceTimer.current) clearTimeout(announceTimer.current);
    announceTimer.current = setTimeout(
      () => setAnnouncement((a) => ({ ...a, [channel]: message })), 60,
    );
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" aria-atomic="true" className="sr-only">{announcement.polite}</div>
      <div aria-live="assertive" aria-atomic="true" className="sr-only">{announcement.assertive}</div>
      {/* --toast-offset is set by pages with a fixed bottom bar (e.g. settings
          unsaved-changes) so toasts stack above it instead of overlapping. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--toast-offset,4.25rem)+0.75rem)] z-[90] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-[calc(var(--toast-offset,0.75rem)+0.75rem)] sm:items-end">
        {toasts.map((t) => (
          <div key={t.id}
            className={`animate-rise pointer-events-auto flex max-w-sm items-start gap-2 rounded-md border bg-background px-4 py-3 shadow-lg ${t.kind === "error" ? "border-error" : "border-success"}`}>
            {t.kind === "error"
              ? <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
              : <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />}
            <p className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]">{t.message}</p>
            <button aria-label={`Dismiss notification: ${t.message}`} className="-my-2 -mr-2 grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
