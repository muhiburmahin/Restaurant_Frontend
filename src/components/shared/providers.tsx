"use client";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { CartProvider } from "@/features/cart/cart-context";
import { ThemeProvider } from "./theme-provider";

/**
 * Root providers only: theme, toast and cart are used site-wide.
 * TanStack Query lives in ./query-provider and is scoped to the routes
 * that use it, keeping its runtime out of every other page's bundle.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <CartProvider>{children}</CartProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
