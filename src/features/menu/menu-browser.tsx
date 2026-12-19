"use client";
import { ArrowRight, Search, SearchX, TriangleAlert, X } from "lucide-react";
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchMenuItems } from "@/lib/api/client";
import type { ApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/query/client";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, SampleBadge } from "@/components/ui/misc";
import { DishCard } from "@/features/menu/dish-card";
import type { Category, Dish } from "@/lib/types";
import { countLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

const DIETARY_FILTERS = [
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "gluten-free", label: "Gluten-free" },
] as const;

const ALLERGEN_FILTERS = ["dairy", "gluten", "nuts", "egg", "fish", "shellfish"] as const;

type DietaryFilter = (typeof DIETARY_FILTERS)[number]["id"];
type AllergenFilter = (typeof ALLERGEN_FILTERS)[number];
/** Category id from the API, or the local "all" tab. */
type CategoryFilter = "all" | (string & {});

function FilterChip({
  label, active, onToggle,
}: { label: string; active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] px-4 py-2 text-sm font-semibold capitalize transition-colors",
        active
          ? "border-secondary bg-secondary text-on-dark"
          : "border-line bg-background text-ink hover:border-gold-text",
      )}
    >
      {label}
      {active && <X className="size-3.5" aria-hidden />}
    </button>
  );
}

/**
 * Menu browsing: sticky category tabs with counts, dietary multi-filter (AND),
 * allergen-exclude filter, search (initialised from ?q=), clear-all, grid,
 * tasting block and allergen strip.
 */
export function MenuBrowser({ dishes: initialDishes, categories, initialCategory, initialQuery }: {
  dishes: Dish[]; categories: Category[];
  /** From the server page's searchParams. Reading them here with
      useSearchParams forced a client-side-rendering bailout: the SSR
      HTML held only the skeleton, so the LCP dish image started after
      hydration and the filter bar shifted in (batch33 CLS ~0.02). */
  initialCategory?: string; initialQuery?: string;
}) {
  // Client server-state: SSR data as initialData, background refresh from API,
  // stable key, keepPreviousData so filtering never flashes empty.
  const { data: dishes = initialDishes } = useQuery<
    Dish[], ApiError, Dish[], typeof queryKeys.menuItems
  >({
    queryKey: queryKeys.menuItems,
    queryFn: fetchMenuItems,
    initialData: initialDishes,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>(
    initialCategory && categories.some((c) => c.id === initialCategory) ? initialCategory : "all",
  );
  const [dietary, setDietary] = useState<ReadonlySet<DietaryFilter>>(new Set());
  const [excludedAllergens, setExcludedAllergens] = useState<ReadonlySet<AllergenFilter>>(new Set());
  const [query, setQuery] = useState(initialQuery ?? "");

  const categoryOrder = useMemo(
    () => new Map(categories.map((c, i) => [c.id, i])),
    [categories],
  );
  const countFor = (id: string) =>
    id === "all" ? dishes.length : dishes.filter((d) => d.category === id).length;

  const toggle = <T extends string>(
    set: ReadonlySet<T>, value: T, apply: (s: ReadonlySet<T>) => void,
  ) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value); else next.add(value);
    apply(next);
  };

  const hasFilters =
    activeCategory !== "all" || dietary.size > 0 || excludedAllergens.size > 0 || query.trim() !== "";

  function clearAll() {
    setActiveCategory("all");
    setDietary(new Set());
    setExcludedAllergens(new Set());
    setQuery("");
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes
      .filter((d) => activeCategory === "all" || d.category === activeCategory)
      .filter((d) => [...dietary].every((tag) => d.dietary.includes(tag)))
      .filter((d) => ![...excludedAllergens].some((a) => d.allergens.includes(a)))
      .filter((d) => {
        if (!q) return true;
        const categoryLabel = categories.find((c) => c.id === d.category)?.label ?? d.category;
        return `${d.name} ${d.description} ${categoryLabel} ${d.dietary.join(" ")}`
          .toLowerCase()
          .includes(q);
      })
      .sort(
        (a, b) =>
          (categoryOrder.get(a.category) ?? 99) - (categoryOrder.get(b.category) ?? 99) ||
          a.name.localeCompare(b.name),
      );
  }, [dishes, categories, categoryOrder, activeCategory, dietary, excludedAllergens, query]);

  const tabs = [{ id: "all", label: "All dishes" }, ...categories.map((c) => ({ id: c.id, label: c.label }))];

  return (
    <div>
      {/* Sticky category tabs (below the 72px header) */}
      <div className="sticky top-[72px] z-30 -mx-5 border-b border-line bg-background/95 px-5 backdrop-blur sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10">
        <div className="flex gap-2 overflow-x-auto py-3" role="group" aria-label="Menu categories">
          {tabs.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveCategory(tab.id)}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border-[1.5px] px-4 py-2 text-[15px] font-semibold transition-colors",
                  active
                    ? "border-secondary bg-secondary text-on-dark"
                    : "border-line bg-background text-ink hover:border-gold-text",
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-bold",
                    active ? "bg-primary text-on-primary" : "bg-surface text-gold-text",
                  )}
                >
                  {countFor(tab.id)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter row */}
      <div className="mt-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-auto sm:max-w-sm">
            <label htmlFor="menu-search" className="sr-only">Search the menu</label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-gold-text" aria-hidden />
            <input
              id="menu-search"
              name="menu-search"
              type="search"
              autoComplete="off"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes, e.g. salmon"
              className="min-h-12 w-full rounded-input border border-line bg-surface py-3 pl-11 pr-11 text-base text-ink placeholder:text-ink-muted transition-colors hover:border-gold-text focus:border-gold-text focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-1 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:text-ink"
              >
                <X className="size-5" aria-hidden />
              </button>
            )}
          </div>
          <p className="text-[15px] font-medium text-ink-muted" aria-live="polite">
            {visible.length === dishes.length
              ? countLabel(dishes.length, "dish", "dishes")
              : `${visible.length} of ${countLabel(dishes.length, "dish", "dishes")}`}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-2 text-[15px] font-semibold text-gold-text underline-offset-4 hover:underline"
            >
              <X className="size-4" aria-hidden /> Clear all filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Dietary:</span>
          {DIETARY_FILTERS.map((f) => (
            <FilterChip
              key={f.id}
              label={f.label}
              active={dietary.has(f.id)}
              onToggle={() => toggle(dietary, f.id, setDietary)}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Exclude allergens:</span>
          {ALLERGEN_FILTERS.map((a) => (
            <FilterChip
              key={a}
              label={a}
              active={excludedAllergens.has(a)}
              onToggle={() => toggle(excludedAllergens, a, setExcludedAllergens)}
            />
          ))}
        </div>
      </div>

      {/* Dish grid / empty state */}
      {visible.length > 0 ? (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((dish, i) => (
            <DishCard key={dish.id} dish={dish} headingLevel={2} eager={i === 0} />
          ))}
        </div>
      ) : (
        <div className="mt-8">
          <EmptyState
            icon={<SearchX className="size-10" aria-hidden />}
            title={query.trim() ? `Nothing matches '${query.trim()}'` : "Nothing matches those filters"}
            line="Try a different search, or clear the filters to see the whole menu again."
            action={
              <Button type="button" onClick={clearAll}>
                Clear search &amp; filters
              </Button>
            }
          />
        </div>
      )}

      {/* Tasting block */}
      <section className="on-dark mt-14 rounded-lg bg-secondary p-6 text-on-dark sm:p-10" aria-labelledby="tasting-heading">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <p className="eyebrow">Chef&apos;s counter</p>
            <h2 id="tasting-heading" className="mt-2 font-display text-3xl font-semibold leading-tight">
              The hearth tasting
            </h2>
            <p className="mt-3 text-lg text-on-dark/80">
              Five courses cooked in front of you, straight off the embers — the menu follows the
              market and the fire, so it changes with the week. Ask us about the current tasting,
              or see upcoming dates and pricing on Events.
            </p>
            <div className="mt-3">
              <SampleBadge />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/reservations" size="lg">Reserve the counter</ButtonLink>
            <ButtonLink href="/events" size="lg" variant="ghostDark">
              See events <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Allergen strip */}
      <p className="mt-8 flex items-start gap-2.5 rounded-lg border border-warning/50 bg-warning/10 px-5 py-4 text-[15px]">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
        <span>
          <strong>Allergies:</strong> the filters above help you browse, but our kitchen handles
          dairy, gluten, nuts, egg, fish and shellfish. Always tell us about allergies in your
          order note or booking — and again to your server — so we can cook safely for you.
        </span>
      </p>
    </div>
  );
}
