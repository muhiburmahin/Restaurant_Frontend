"use client";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { money } from "@/lib/format";
import { useCart } from "./cart-context";

export function CartDrawer() {
  const { items, subtotal, drawerOpen, setDrawerOpen, setQty, remove } = useCart();
  const panelRef = useRef<HTMLElement>(null);
  // Closing via a link navigates to a new page: restoring focus to the
  // bag button there would drop the keyboard user mid-navbar, past the
  // skip link (batch32 keyboard audit). Only restore on plain close.
  const navigatingRef = useRef(false);
  useEffect(() => {
    if (!drawerOpen) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.querySelector<HTMLElement>("button, a[href]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setDrawerOpen(false); return; }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (focusables.length === 0) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      // Removing a row (or qty to zero) unmounts the focused button and
      // focus falls to <body>; recapture it inside the modal drawer
      // instead of letting Tab walk the page behind (batch42).
      if (!panelRef.current.contains(document.activeElement)) {
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      if (!navigatingRef.current) previouslyFocused?.focus?.();
      navigatingRef.current = false;
    };
  }, [drawerOpen, setDrawerOpen]);
  // Row removal unmounts the focused control: pull focus back to the
  // drawer's first control immediately rather than leaving it on <body>.
  useEffect(() => {
    if (!drawerOpen) return;
    const active = document.activeElement;
    if (!active || active === document.body) {
      panelRef.current?.querySelector<HTMLElement>("button, a[href]")?.focus();
    }
  }, [items, drawerOpen]);
  if (!drawerOpen) return null;
  return (
    <div className="fixed inset-0 z-[80] bg-secondary/60" onClick={() => setDrawerOpen(false)}>
      <aside ref={panelRef} role="dialog" aria-modal="true" aria-label="Your order bag"
        className="animate-slide-in absolute right-0 top-0 flex h-full w-full max-w-[420px] flex-col bg-background shadow-lg"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line p-5">
          <h2 className="font-display text-2xl font-semibold">Your order</h2>
          <button onClick={() => setDrawerOpen(false)} aria-label="Close order bag" className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-surface">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {items.length === 0 ? (
            <EmptyState icon={<ShoppingBag className="size-8" aria-hidden />} title="Your bag is empty"
              line="Add something from the menu and it will show up here."
              action={<ButtonLink href="/menu" onClick={() => { navigatingRef.current = true; setDrawerOpen(false); }}>View menu</ButtonLink>} />
          ) : items.map((item) => (
            <div key={item.dishId} className="flex gap-3 rounded-md border border-line bg-surface/50 p-3">
              {item.imageUrl
                ? <Image src={item.imageUrl} alt="" width={72} height={54} className="h-[54px] w-[72px] rounded-sm object-cover" />
                : <div className="flex h-[54px] w-[72px] items-center justify-center rounded-sm bg-surface text-gold-text"><ShoppingBag className="size-5" aria-hidden /></div>}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/menu/${item.slug}`} onClick={() => { navigatingRef.current = true; setDrawerOpen(false); }} className="font-semibold leading-snug">{item.name}</Link>
                  <span className="font-semibold text-gold-text">{money(item.price * item.qty)}</span>
                </div>
                {item.note && <p className="text-sm text-ink-muted">Note: {item.note}</p>}
                <div className="mt-2 flex items-center gap-2">
                  <button aria-label={`One less ${item.name}`} onClick={() => setQty(item.dishId, item.qty - 1)} className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line hover:bg-surface"><Minus className="size-4" aria-hidden /></button>
                  <span aria-label={`Quantity ${item.qty}`} className="min-w-6 text-center font-semibold">{item.qty}</span>
                  <button aria-label={`One more ${item.name}`} onClick={() => setQty(item.dishId, item.qty + 1)} className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line hover:bg-surface"><Plus className="size-4" aria-hidden /></button>
                  <button aria-label={`Remove ${item.name}`} onClick={() => remove(item.dishId)} className="ml-auto flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-error"><Trash2 className="size-4" aria-hidden /> Remove</button>
                </div>
              </div>
            </div>
          ))}
        </div>
        {items.length > 0 && (
          <div className="space-y-3 border-t border-line p-5">
            <div className="flex justify-between text-lg font-semibold"><span>Subtotal</span><span>{money(subtotal)}</span></div>
            <p className="text-sm text-ink-muted">Tax, tip and delivery calculated at checkout. 0% marketplace commission — you order direct.</p>
            <ButtonLink href="/order" className="w-full" size="lg" onClick={() => { navigatingRef.current = true; setDrawerOpen(false); }}>Go to checkout</ButtonLink>
          </div>
        )}
      </aside>
    </div>
  );
}
