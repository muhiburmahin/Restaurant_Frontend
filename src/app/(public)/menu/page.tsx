import type { Metadata } from "next";
import { ApiUnavailable } from "@/components/shared/api-unavailable";
import { pageMetadata } from "@/lib/seo";
import { QueryProvider } from "@/components/shared/query-provider";
import { SampleBadge } from "@/components/ui/misc";
import { MenuBrowser } from "@/features/menu/menu-browser";
import { getCategories, getDishes } from "@/lib/api";

export const metadata: Metadata = pageMetadata({
  title: "Menu",
  description: "The Ember & Oak menu — starters, mains, sides, desserts and drinks from the oak hearth. Filter by dietary needs, exclude allergens, and order direct for pickup or delivery.",
  path: "/menu",
});

export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string | string[]; q?: string | string[] }>;
}) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  let dishesRes: Awaited<ReturnType<typeof getDishes>> | null = null;
  let categoriesRes: Awaited<ReturnType<typeof getCategories>> | null = null;
  try {
    [dishesRes, categoriesRes] = await Promise.all([getDishes(), getCategories()]);
  } catch {
    return (
      <>
        <section className="on-dark bg-secondary py-14 text-on-dark sm:py-16">
          <div className="container-x">
            <p className="eyebrow">Menu</p>
            <h1 className="mt-2 font-display text-4xl font-semibold leading-tight sm:text-5xl">
              From the hearth
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-on-dark/80">
              Everything below touches oak fire. Order direct for pickup or delivery — 0%
              marketplace commission, so the kitchen keeps what you pay.
            </p>
          </div>
        </section>
        <ApiUnavailable heading="The live menu is temporarily unavailable." />
      </>
    );
  }
  const isSample = dishesRes.isSample || categoriesRes.isSample;

  return (
    <>
      <section className="on-dark bg-secondary py-14 text-on-dark sm:py-16">
        <div className="container-x">
          <p className="eyebrow">Menu</p>
          <h1 className="mt-2 font-display text-4xl font-semibold leading-tight sm:text-5xl">
            From the hearth
          </h1>
          <p className="mt-3 max-w-2xl text-lg text-on-dark/80">
            Everything below touches oak fire. Order direct for pickup or delivery — 0%
            marketplace commission, so the kitchen keeps what you pay.
          </p>
          {isSample && (
            <div className="mt-4">
              <SampleBadge />
            </div>
          )}
        </div>
      </section>

      <div className="container-x pb-16 sm:pb-20">
        <QueryProvider>
          <MenuBrowser
            key={`${one(params.category) ?? ""}|${one(params.q) ?? ""}`}
            dishes={dishesRes.data}
            categories={categoriesRes.data}
            initialCategory={one(params.category)}
            initialQuery={one(params.q)}
          />
        </QueryProvider>
      </div>
    </>
  );
}
