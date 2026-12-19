"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useCart } from "./cart-context";

// The drawer is closed on first paint on every public page, so its code
// (items list, focus trap, images) loads on first open instead of shipping
// in every public page's initial bundle. Once opened it stays mounted, so
// close/reopen behaviour (focus restore, scroll lock) is unchanged.
const CartDrawer = dynamic(
  () => import("./cart-drawer").then((m) => m.CartDrawer),
  { ssr: false },
);

export function CartDrawerLazy() {
  const { drawerOpen } = useCart();
  const [everOpened, setEverOpened] = useState(false);
  // Adjust-state-during-render: latch open on first open, stay mounted after.
  if (drawerOpen && !everOpened) setEverOpened(true);
  if (!everOpened && !drawerOpen) return null;
  return <CartDrawer />;
}
