"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CartItem, Dish } from "@/lib/types";

export interface CartState {
  items: CartItem[]; count: number; subtotal: number; drawerOpen: boolean;
  add: (dish: Dish, qty?: number, note?: string) => void;
  remove: (dishId: string) => void;
  setQty: (dishId: string, qty: number) => void;
  clear: () => void;
  setDrawerOpen: (open: boolean) => void;
}
const CartCtx = createContext<CartState | null>(null);
const KEY = "ember-oak-cart-v1";

/** Stored cart JSON is untrusted: keep only well-formed CartItems. */
function isCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item: Record<string, unknown> = { ...value };
  return (
    typeof item.dishId === "string" &&
    typeof item.slug === "string" &&
    typeof item.name === "string" &&
    typeof item.price === "number" && Number.isFinite(item.price) &&
    typeof item.qty === "number" && Number.isFinite(item.qty) &&
    (item.note === undefined || typeof item.note === "string") &&
    (item.imageUrl === null || typeof item.imageUrl === "string")
  );
}

function parseStoredCart(raw: string): CartItem[] {
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.filter(isCartItem) : [];
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // Hydration-safe localStorage read: must run after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setItems(parseStoredCart(raw));
    } catch { /* corrupted storage -> start empty */ }
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated) localStorage.setItem(KEY, JSON.stringify(items));
  }, [items, hydrated]);

  const add = useCallback((dish: Dish, qty = 1, note?: string) => {
    setItems((prev) => {
      const found = prev.find((i) => i.dishId === dish.id);
      if (found) return prev.map((i) => i.dishId === dish.id ? { ...i, qty: i.qty + qty, note: note ?? i.note } : i);
      return [...prev, { dishId: dish.id, slug: dish.slug, name: dish.name, price: dish.price, qty, note, imageUrl: dish.imageUrl }];
    });
  }, []);
  const remove = useCallback((dishId: string) => setItems((p) => p.filter((i) => i.dishId !== dishId)), []);
  const setQty = useCallback((dishId: string, qty: number) => {
    setItems((p) => qty <= 0 ? p.filter((i) => i.dishId !== dishId) : p.map((i) => i.dishId === dishId ? { ...i, qty } : i));
  }, []);
  const clear = useCallback(() => setItems([]), []);
  const value = useMemo<CartState>(() => ({
    items, drawerOpen, add, remove, setQty, clear, setDrawerOpen,
    count: items.reduce((s, i) => s + i.qty, 0),
    subtotal: items.reduce((s, i) => s + i.qty * i.price, 0),
  }), [items, drawerOpen, add, remove, setQty, clear]);
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
