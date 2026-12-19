"use client";
import { Ban, Plus } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { useCart } from "@/features/cart/cart-context";
import type { Dish } from "@/lib/types";

/** Client island for DishCard's add-to-order action (cart + toast). */
export function DishAddButton({ dish }: { dish: Dish }) {
  const { add } = useCart();
  const { toast } = useToast();
  return (
    <button disabled={dish.isSoldOut}
      onClick={() => { add(dish); toast(`${dish.name} added to your order.`); }}
      className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-[1.5px] border-secondary px-5 py-2.5 text-[15px] font-semibold transition-colors hover:bg-secondary hover:text-on-dark disabled:cursor-not-allowed disabled:border-line disabled:text-ink-muted disabled:hover:bg-transparent">
      {dish.isSoldOut ? <><Ban className="size-4" aria-hidden /> Sold out today</> : <><Plus className="size-4" aria-hidden /> Add to order</>}
    </button>
  );
}
