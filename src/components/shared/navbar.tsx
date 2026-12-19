"use client";
import { Menu, Phone, ShoppingBag, User, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { useCart } from "@/features/cart/cart-context";
import { usePublicRestaurant, useSiteThemeSync } from "@/features/public-content/client";
import type { RestaurantProfile } from "@/features/public-content/mappers";
import { LinkPending } from "./link-pending";
import { ThemeToggle } from "./theme-toggle";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/reservations", label: "Reservations" },
  { href: "/menu", label: "Menu" },
  { href: "/private-dining", label: "Private Dining" },
  { href: "/events", label: "Events" },
  { href: "/gift-cards", label: "Gift Cards" },
  { href: "/about", label: "Our Story" },
  { href: "/contact", label: "Visit" },
] as const;

export function Navbar({ restaurant: restaurantProp }: { restaurant?: RestaurantProfile } = {}) {
  const { restaurant } = usePublicRestaurant(restaurantProp);
  useSiteThemeSync();
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const { count, setDrawerOpen } = useCart();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      // The focused menu link unmounts on close; without this the
      // keyboard focus drops to <body> (batch32 keyboard audit).
      menuButtonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="on-dark sticky top-0 z-50 bg-secondary text-on-dark shadow-md">
      <div className="container-x container-wide flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-1 py-1">
        <Link href="/" className="flex min-h-11 items-center gap-2" aria-label={`${restaurant.name} home`}>
          <Image src="/logo/logo-light.svg" alt={restaurant.name} width={150} height={40} className="h-9 w-auto" />
        </Link>
        <nav aria-label="Main" className="mx-auto hidden flex-wrap items-center justify-center gap-1 nav:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? "page" : undefined}
              className={cn("flex min-h-11 items-center whitespace-nowrap rounded-full px-3 text-[15px] font-medium hover:bg-secondary-soft hover:text-primary-on-dark",
                pathname.startsWith(item.href) && "text-primary-on-dark")}>
              {item.label}<LinkPending className="ml-1.5" />
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 nav:ml-0">
          <a href={restaurant.phoneHref} aria-label={`Call ${restaurant.phone}`} className="hidden min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-secondary-soft sm:flex">
            <Phone className="size-5" aria-hidden />
          </a>
          {/* Prefetch policy: main nav + Book a Table keep the default
              (static conversion pages; /reservations is dynamic, so its
              prefetch stops at the loading boundary). /account is a heavy
              private page most guests never open — never prefetched. */}
          <Link href="/account" prefetch={false} aria-label="My account" className="hidden min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-secondary-soft sm:flex">
            <User className="size-5" aria-hidden /><LinkPending className="ml-1" />
          </Link>
          <button onClick={() => setDrawerOpen(true)} aria-label={`Open order bag, ${count} item${count === 1 ? "" : "s"}`}
            className="relative flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-secondary-soft">
            <ShoppingBag className="size-5" aria-hidden />
            {count > 0 && <span className="absolute right-0 top-0 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-on-primary">{count}</span>}
          </button>
          <span className="hidden xl:block"><ThemeToggle dark /></span>
          <ButtonLink href="/reservations" className="ml-1 hidden whitespace-nowrap sm:inline-flex">Book a Table</ButtonLink>
          <button ref={menuButtonRef} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? "Close menu" : "Open menu"}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-secondary-soft nav:hidden">
            {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line-dark px-5 pb-6 pt-2 nav:hidden">
          {[...NAV, { href: "/gallery", label: "Gallery" }, { href: "/catering", label: "Catering" }, { href: "/loyalty", label: "Loyalty" }, { href: "/account", label: "My Account" }].map((item) => (
            <Link key={item.href} href={item.href} prefetch={item.href === "/account" ? false : undefined} onClick={() => setOpen(false)}
              className="flex min-h-12 items-center border-b border-line-dark/60 font-display text-xl">
              {item.label}<LinkPending className="ml-2" />
            </Link>
          ))}
          <ButtonLink href="/reservations" size="lg" className="mt-5 w-full" onClick={() => setOpen(false)}>Book a Table</ButtonLink>
        </nav>
      )}
    </header>
  );
}
