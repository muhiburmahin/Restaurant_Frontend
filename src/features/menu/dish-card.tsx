// Server-renderable card: only the add-to-order button is a client island
// (./dish-add-button), so home/dish pages ship no card JS. MenuBrowser
// (client) bundles it as before.
import { Ban, Leaf, Sprout, WheatOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/misc";
import { DishAddButton } from "./dish-add-button";
import { money } from "@/lib/format";
import type { Dish } from "@/lib/types";

export function DietaryIcons({ dietary }: { dietary: readonly string[] }) {
  return (
    <span className="inline-flex flex-wrap gap-2">
      {dietary.map((d) => (
        <span key={d} className="inline-flex items-center gap-1 text-[12.5px] font-medium capitalize text-ink-muted">
          {d === "vegan" ? <Sprout className="size-4" aria-hidden /> : d === "vegetarian" ? <Leaf className="size-4" aria-hidden /> : d === "gluten-free" ? <WheatOff className="size-4" aria-hidden /> : null}
          {d.replace("-", " ")}
        </span>
      ))}
    </span>
  );
}

export function DishCard({ dish, headingLevel = 3, eager = false }: {
  dish: Dish; headingLevel?: 2 | 3;
  /** First card on /menu is the desktop LCP image (batch33): load it
      eagerly at high priority; every other card stays lazy. */
  eager?: boolean;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  // Accessible name must contain the visible badge/placeholder text
  // (WCAG label-in-name; Lighthouse label-content-name-mismatch).
  const linkLabel = [
    `View ${dish.name}`,
    ...dish.badges,
    ...(dish.isSoldOut ? ["Sold out"] : []),
    ...(dish.imageUrl ? [] : ["Photo with the client shoot"]),
  ].join(" — ");
  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-line bg-background shadow-sm transition-shadow hover:shadow-card-hover">
      <Link href={`/menu/${dish.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-surface" aria-label={linkLabel}>
        {dish.imageUrl ? (
          <Image src={dish.imageUrl} alt={dish.imageAlt} fill sizes="(max-width:640px) 100vw, (max-width:1024px) 50vw, 400px"
            {...(eager ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <span className="flex h-full flex-col items-center justify-center gap-2 text-ink-muted">
            <Image src="/logo/ember-flame.svg" alt="" width={40} height={40} className="opacity-60" />
            <span className="text-sm">Photo with the client shoot</span>
          </span>
        )}
        {dish.badges.map((b) => <span key={b} className="absolute left-3 top-3"><Badge tone="gold">{b}</Badge></span>)}
        {dish.isSoldOut && <span className="absolute right-3 top-3"><Badge tone="dark"><Ban className="size-3.5" aria-hidden /> Sold out</Badge></span>}
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-start justify-between gap-3">
          <Heading className="font-display text-xl font-semibold leading-snug">
            <Link href={`/menu/${dish.slug}`} className="hover:text-gold-text">{dish.name}</Link>
          </Heading>
          <span className="shrink-0 font-semibold text-gold-text">{money(dish.price)}</span>
        </div>
        <p className="text-[15px] leading-relaxed text-ink-muted">{dish.description}</p>
        <DietaryIcons dietary={dish.dietary} />
        {dish.allergens.length > 0 && <p className="text-[12.5px] text-ink-muted">Contains: {dish.allergens.join(", ")}</p>}
        <DishAddButton dish={dish} />
      </div>
    </article>
  );
}
