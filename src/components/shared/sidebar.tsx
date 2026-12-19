"use client";
import {
  Calendar, ChartColumn, LayoutDashboard, Mail, MessageSquare, Settings,
  ShoppingBag, User, Users, Utensils, ArrowLeft, FileText, Wallet, Wrench,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { SampleBadge } from "@/components/ui/misc";
import { LinkPending } from "./link-pending";
import { ThemeToggle } from "./theme-toggle";
import { cn } from "@/lib/utils";

interface DashboardNavItem {
  href: string; label: string; icon: LucideIcon; exact?: boolean;
}
const NAV: readonly DashboardNavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/reports", label: "Reports", icon: ChartColumn },
  { href: "/dashboard/reservations", label: "Reservations", icon: Calendar },
  { href: "/dashboard/orders", label: "Orders", icon: ShoppingBag },
  { href: "/dashboard/menu-management", label: "Menu Manager", icon: Utensils },
  { href: "/dashboard/customers", label: "Customers", icon: User },
  { href: "/dashboard/enquiries", label: "Enquiries", icon: Mail },
  { href: "/dashboard/reviews", label: "Reviews", icon: MessageSquare },
  { href: "/dashboard/staff", label: "Staff & Roles", icon: Users },
  { href: "/dashboard/content", label: "Content & Site", icon: FileText },
  { href: "/dashboard/finance", label: "Finance", icon: Wallet },
  { href: "/dashboard/operations", label: "Operations", icon: Wrench },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const isActive = (href: string, exact?: boolean) => exact ? pathname === href : pathname.startsWith(href);
  // Mobile nav scrolls horizontally; bring the active item into view so the
  // current section is never cut off off-screen (QA batch 8).
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = active.offsetLeft - nav.clientWidth / 2 + active.clientWidth / 2;
    }
  }, [pathname]);
  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[260px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:font-semibold focus:text-on-primary">
        Skip to content
      </a>
      <aside aria-label="Dashboard sidebar" className="on-dark bg-secondary text-on-dark lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        {/* flex-wrap: at lg the sidebar is 260px — logo + theme toggle +
            sample badge do not fit one row, and without wrap the logo
            link was squeezed to 0px wide (invisible, focus ring on
            nothing; QA batch 27). Badge/toggle wrap below the logo. */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          {/* Prefetch policy: no prefetch for dashboard routes — all 13 nav
              links sit in the viewport, so the default would download every
              heavy section (~31KB RSC each + its JS) on every dashboard
              page. Clicks fetch one static payload; LinkPending covers the
              slow-network gap (loading.tsx does not show on client nav
              to static routes, QA batch 31). "Back to site" keeps the default. */}
          <Link href="/dashboard" prefetch={false} aria-label="Ember & Oak dashboard" className="shrink-0">
            <Image src="/logo/logo-light.svg" alt="Ember & Oak" width={140} height={38} className="h-8 w-auto" />
          </Link>
          <span className="flex items-center gap-2"><span className="hidden min-[420px]:block"><ThemeToggle dark /></span><SampleBadge onDark className="whitespace-nowrap" /></span>
        </div>
        <nav ref={navRef} aria-label="Dashboard" className="relative flex gap-1 overflow-x-auto px-3 pb-4 lg:flex-col lg:overflow-visible">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} prefetch={false} aria-current={isActive(item.href, item.exact) ? "page" : undefined}
              className={cn("flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3.5 text-[15px] font-medium hover:bg-secondary-soft hover:text-primary-on-dark",
                isActive(item.href, item.exact) && "bg-secondary-soft text-primary-on-dark")}>
              <item.icon className="size-5" aria-hidden />{item.label}<LinkPending />
            </Link>
          ))}
          <Link href="/" className="mt-2 flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3.5 text-[15px] text-on-dark/75 hover:bg-secondary-soft hover:text-primary-on-dark">
            <ArrowLeft className="size-5" aria-hidden />Back to site<LinkPending />
          </Link>
        </nav>
        <p className="hidden px-5 pb-6 text-sm text-on-dark/60 lg:block">
          Deny-by-default roles: staff see only what the owner grants, per module and action.
        </p>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 px-5 py-8 outline-none focus-visible:shadow-none sm:px-8">{children}</main>
    </div>
  );
}
