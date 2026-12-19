"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePublicRestaurant } from "@/features/public-content/client";
import type { RestaurantProfile } from "@/features/public-content/mappers";
import { isDemoMode } from "@/lib/api/config";
import { LinkPending } from "./link-pending";

const COLS: { title: string; links: { href: string; label: string }[] }[] = [
  { title: "Visit", links: [
    { href: "/reservations", label: "Reservations" }, { href: "/waitlist", label: "Waitlist" },
    { href: "/track?type=reservation", label: "Find my reservation" },
    { href: "/contact", label: "Find us & hours" }, { href: "/faq", label: "FAQ" }] },
  { title: "Eat & drink", links: [
    { href: "/menu", label: "Menu" }, { href: "/order", label: "Order direct" },
    { href: "/gift-cards", label: "Gift cards" }, { href: "/loyalty", label: "Loyalty" },
    { href: "/track", label: "Track your order" }] },
  { title: "Gather", links: [
    { href: "/private-dining", label: "Private dining" }, { href: "/events", label: "Events" },
    { href: "/catering", label: "Catering" }, { href: "/gallery", label: "Gallery" }] },
  { title: "Company", links: [
    { href: "/about", label: "Our story" }, { href: "/careers", label: "Careers" },
    { href: "/press", label: "Press" }, { href: "/owner-roi", label: "For owners" },
    { href: "/privacy", label: "Privacy" }, { href: "/terms", label: "Terms" }] },
];

export function Footer({ restaurant: restaurantProp }: { restaurant?: RestaurantProfile } = {}) {
  const { restaurant } = usePublicRestaurant(restaurantProp);
  const pathname = usePathname();
  // Clearance for the fixed mobile StickyBar (min-h-14, hidden on
  // /order and sm+): without it the bar permanently covers the
  // footer's last line at max scroll (QA batch 29 reflow audit).
  const barClearance = pathname.startsWith("/order") ? "" : "pb-16 sm:pb-0";
  const closedDays = restaurant.hours.filter((h) => h.venue === "Closed").map((h) => `${h.day}s`);
  const hoursNote = closedDays.length
    ? `Closed ${closedDays.join(" & ")} · Kitchen until ${restaurant.kitchenCloseTime}`
    : `Kitchen until ${restaurant.kitchenCloseTime}`;
  return (
    <footer className={`on-dark bg-secondary text-on-dark ${barClearance}`}>
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <Image src="/logo/logo-light.svg" alt={restaurant.name} width={170} height={46} className="h-10 w-auto" />
          <p className="mt-4 max-w-xs text-on-dark/75">{restaurant.tagline}</p>
          <p className="mt-4 text-on-dark/75">{restaurant.address}<br />
            <a className="underline-offset-4 hover:underline" href={restaurant.phoneHref}>{restaurant.phone}</a><br />
            <a className="underline-offset-4 hover:underline" href={`mailto:${restaurant.email}`}>{restaurant.email}</a>
          </p>
          <p className="mt-4 text-sm text-on-dark/60">{hoursNote}</p>
        </div>
        {COLS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h3 className="eyebrow">{col.title}</h3>
            <ul className="mt-3 space-y-1">
              {/* prefetch={false}: 18 footer links entering the viewport
                  would otherwise prefetch 18 full static routes. */}
              {col.links.map((l) => (
                <li key={l.href}><Link href={l.href} prefetch={false} className="flex min-h-11 items-center text-on-dark/85 hover:text-primary-on-dark">{l.label}<LinkPending className="ml-2" /></Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line-dark">
        <div className="container-x flex flex-wrap items-center justify-between gap-2 py-5 text-sm text-on-dark/60">
          <p>© {new Date().getFullYear()} Ember &amp; Oak.{isDemoMode() ? " Portfolio demo — sample data labelled where shown." : ""}</p>
          <p>0% marketplace commission when you order direct.</p>
        </div>
      </div>
    </footer>
  );
}
