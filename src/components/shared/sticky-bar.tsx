"use client";
import { Calendar, Phone, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/features/cart/cart-context";
import { usePublicRestaurant } from "@/features/public-content/client";
import { LinkPending } from "./link-pending";

/** Mobile sticky Call / Reserve / Order bar. Hidden on checkout (design rule). */
export function StickyBar() {
  const pathname = usePathname();
  const { count } = useCart();
  const { restaurant } = usePublicRestaurant();
  if (pathname.startsWith("/order")) return null;
  const cls = "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12.5px] font-semibold";
  return (
    <div className="on-dark fixed inset-x-0 bottom-0 z-40 border-t border-line-dark bg-secondary text-on-dark sm:hidden">
      <div className="flex">
        <a href={restaurant.phoneHref} className={cls}><Phone className="size-5" aria-hidden />Call</a>
        <Link href="/reservations" prefetch={false} className={`${cls} bg-primary text-on-primary`}><Calendar className="size-5" aria-hidden />Reserve<LinkPending className="absolute right-2 top-2" /></Link>
        <Link href="/menu" className={cls}>
          <span className="relative"><ShoppingBag className="size-5" aria-hidden />
            {count > 0 && <span className="absolute -right-3 -top-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-primary px-0.5 text-[10px] font-bold text-on-primary">{count}</span>}
          </span>Order<LinkPending className="absolute right-2 top-2" />
        </Link>
      </div>
    </div>
  );
}
