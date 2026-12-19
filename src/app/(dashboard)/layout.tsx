import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/shared/sidebar";
import { DashboardSlots } from "./dashboard-slots";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

/**
 * Dashboard parallel routes: @analytics + @notifications render beside the
 * dashboard home, each with own loading/error/default, so one slow panel
 * never blocks the others. Slots hide on sub-pages (client guard).
 */
export default function DashboardLayout({ children, analytics, notifications }:
  { children: ReactNode; analytics: ReactNode; notifications: ReactNode }) {
  return (
    <DashboardShell>
      <DashboardSlots analytics={analytics} notifications={notifications}>
        {children}
      </DashboardSlots>
    </DashboardShell>
  );
}
