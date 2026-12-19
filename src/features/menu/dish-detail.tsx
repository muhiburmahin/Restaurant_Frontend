"use client";
import { Ban, Minus, Plus } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { Badge } from "@/components/ui/misc";
import { BoundButton } from "@/components/ui/bound-button";
import { Field, TextArea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useCart } from "@/features/cart/cart-context";
import { money } from "@/lib/format";
import type { Dish } from "@/lib/types";
import { DietaryIcons } from "./dish-card";

export function DishDetail({ dish }: { dish: Dish }) {
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const { add, setDrawerOpen } = useCart();
  const { toast } = useToast();
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface">
        {dish.imageUrl
          ? <Image src={dish.imageUrl} alt={dish.imageAlt} fill sizes="(max-width:640px) 100vw, 560px" className="object-cover" loading="eager" fetchPriority="high" />
          : <span className="flex h-full flex-col items-center justify-center gap-2 text-ink-muted">
              <Image src="/logo/ember-flame.svg" alt="" width={48} height={48} className="opacity-60" />
              <span className="text-sm">Photo with the client shoot</span></span>}
        {dish.badges.map((b) => <span key={b} className="absolute left-3 top-3"><Badge tone="gold">{b}</Badge></span>)}
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-3xl font-semibold leading-tight">{dish.name}</h2>
          <span className="text-xl font-semibold text-gold-text">{money(dish.price)}</span>
        </div>
        <p className="text-ink-muted">{dish.description}</p>
        <DietaryIcons dietary={dish.dietary} />
        <p className="text-sm text-ink-muted">
          {dish.allergens.length ? <>Contains: <strong className="text-ink">{dish.allergens.join(", ")}</strong>. </> : "No listed allergens. "}
          Tell us about allergies in the note and again to your server.
        </p>
        <p className="text-sm text-ink-muted">Available for: {dish.orderableFor.join(" and ")}.</p>
        <Field id="dish-note" label="Note for the kitchen" optional>
          <TextArea id="dish-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2}
            placeholder="e.g. medium rare, sauce on the side" />
        </Field>
        <div className="mt-auto flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2" role="group" aria-label="Quantity">
            <BoundButton aria-label="One less" atBound={qty <= 1} onClick={() => setQty(qty - 1)}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line aria-disabled:opacity-40"><Minus className="size-4" aria-hidden /></BoundButton>
            <span className="min-w-6 text-center font-semibold" aria-live="polite">{qty}</span>
            <BoundButton aria-label="One more" atBound={qty >= 20} onClick={() => setQty(qty + 1)}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line aria-disabled:opacity-40"><Plus className="size-4" aria-hidden /></BoundButton>
          </div>
          <button disabled={dish.isSoldOut}
            onClick={() => { add(dish, qty, note.trim() || undefined); toast(`${qty} × ${dish.name} added to your order.`); setDrawerOpen(true); }}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-surface disabled:text-ink-muted">
            {dish.isSoldOut ? <><Ban className="size-4" aria-hidden /> Sold out today</> : <>Add {qty} to order · {money(dish.price * qty)}</>}
          </button>
        </div>
        {qty >= 20 && <p className="text-sm text-warning">20 is the most of one dish per online order — call us for larger orders.</p>}
      </div>
    </div>
  );
}
