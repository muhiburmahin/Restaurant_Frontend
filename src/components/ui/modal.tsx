"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

/** shadcn-style dialog primitive (Radix): focus trap, Esc, focus trap + Esc built in; aria-modal set explicitly (Radix does not render it, QA batch 28).
 *  These dialogs mount conditionally (no Dialog.Trigger), so Radix has no
 *  trigger to return focus to — capture the opener on first render and
 *  restore focus to it on close/unmount instead of dropping to <body>. */
export function Modal({ title, onClose, children, wide }:
  { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const [opener] = useState<Element | null>(() =>
    typeof document !== "undefined" ? document.activeElement : null);
  const restoreFocus = useCallback(() => {
    if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
      opener.focus();
    } else {
      // Opener unmounted while the dialog was open (e.g. the row it
      // acted on disappeared after a confirm) — land on <main>
      // instead of dropping keyboard focus to <body> (QA batch 27).
      document.getElementById("main")?.focus();
    }
  }, [opener]);
  useEffect(() => () => {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('[role="dialog"]')) restoreFocus();
  }, [restoreFocus]);
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-secondary/60" />
        <Dialog.Content
          aria-modal="true"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => { e.preventDefault(); restoreFocus(); }}
          className={`animate-rise fixed inset-x-0 bottom-0 z-[81] mx-auto max-h-[92dvh] w-full overflow-y-auto rounded-t-lg bg-background p-6 shadow-lg focus:outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg ${wide ? "max-w-3xl" : "max-w-[560px]"}`}>
          <div className="mb-4 flex items-start justify-between gap-4">
            <Dialog.Title className="font-display text-2xl font-semibold">{title}</Dialog.Title>
            <Dialog.Close aria-label="Close" className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-surface">
              <X className="size-5" aria-hidden />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
