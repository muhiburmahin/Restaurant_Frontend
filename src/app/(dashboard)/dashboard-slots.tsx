"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
export function DashboardSlots({ children, analytics, notifications }:
  { children: ReactNode; analytics: ReactNode; notifications: ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/dashboard";
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {children}
      {isHome && analytics}
      {isHome && (
        <div className="grid gap-6 xl:grid-cols-2">{notifications}</div>
      )}
    </div>
  );
}
