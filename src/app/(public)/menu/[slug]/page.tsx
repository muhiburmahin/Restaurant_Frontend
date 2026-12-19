import { ArrowLeft, ChevronRight, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { SampleBadge, SectionHeading } from "@/components/ui/misc";
import { DishCard } from "@/features/menu/dish-card";
import { DishDetail } from "@/features/menu/dish-detail";
import { getDish, getDishes } from "@/lib/api";
import { CATEGORIES, DISHES } from "@/lib/sample/menu";

export function generateStaticParams(): { slug: string }[] {
  return DISHES.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let dish: Awaited<ReturnType<typeof getDish>>["data"] = null;
  try {
    dish = (await getDish(slug)).data;
  } catch {
    return { title: "Dish", alternates: { canonical: `/menu/${slug}` } };
  }
  if (!dish) return { title: "Dish not found", robots: { index: false, follow: false } };
  return {
    title: dish.name,
    description: `${dish.description} Order direct from Ember & Oak for ${dish.orderableFor.join(" or ")}.`,
    alternates: { canonical: `/menu/${dish.slug}` },
    openGraph: {
      title: `${dish.name} · Ember & Oak`,
      url: `/menu/${dish.slug}`,
      siteName: "Ember & Oak",
      type: "website",
      description: dish.description,
      ...(dish.imageUrl
        ? { images: [{ url: dish.imageUrl, alt: dish.imageAlt }] }
        : {}),
    },
  };
}

export const revalidate = 60;

export default async function DishPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let dish: Awaited<ReturnType<typeof getDish>>["data"];
  let isSample = false;
  let dishesData: Awaited<ReturnType<typeof getDishes>>["data"] = [];
  try {
    const [dishRes, dishesRes] = await Promise.all([getDish(slug), getDishes()]);
    dish = dishRes.data;
    isSample = dishRes.isSample;
    dishesData = dishesRes.data;
  } catch {
    const { ApiUnavailable } = await import("@/components/shared/api-unavailable");
    return <ApiUnavailable heading="Dish details are temporarily unavailable." />;
  }
  if (!dish) notFound();

  const categoryLabel =
    CATEGORIES.find((c) => c.id === dish.category)?.label ?? dish.category;

  const related = dishesData
    .filter((d) => d.slug !== dish.slug)
    .sort((a, b) => {
      const sameCat = Number(b.category === dish.category) - Number(a.category === dish.category);
      if (sameCat !== 0) return sameCat;
      const badge = (badges: string[]) =>
        badges.includes("Signature") ? 0 : badges.includes("Chef's pick") ? 1 : 2;
      return Number(a.isSoldOut) - Number(b.isSoldOut) || badge(a.badges) - badge(b.badges);
    })
    .slice(0, 3);

  return (
    <div className="container-x py-10 sm:py-14">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[15px]">
        <Link
          href="/menu"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full pr-2 font-semibold text-gold-text underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to menu
        </Link>
        <span className="hidden items-center gap-1 text-ink-muted sm:inline-flex">
          <ChevronRight className="size-4" aria-hidden />
          <Link href={`/menu?category=${dish.category}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {categoryLabel}
          </Link>
          <ChevronRight className="size-4" aria-hidden />
          <span aria-current="page" className="font-medium text-ink">{dish.name}</span>
        </span>
        {isSample && <SampleBadge className="ml-2" />}
      </nav>

      <h1 className="sr-only">{dish.name}</h1>
      <div className="mt-4 rounded-lg border border-line bg-background p-5 shadow-sm sm:p-8">
        <DishDetail dish={dish} />
      </div>

      <p className="mt-6 flex items-start gap-2.5 rounded-lg border border-warning/50 bg-warning/10 px-5 py-4 text-[15px]">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
        <span>
          <strong>Allergies:</strong>{" "}
          {dish.allergens.length > 0
            ? `this dish contains ${dish.allergens.join(", ")}. `
            : "no listed allergens in this dish. "}
          Our kitchen handles dairy, gluten, nuts, egg, fish and shellfish — tell us about
          allergies in your order note and again to your server.
        </span>
      </p>

      {/* Related dishes */}
      {related.length > 0 && (
        <section className="mt-14" aria-labelledby="related-heading">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div id="related-heading">
              <SectionHeading eyebrow="Keep going" title="You may also like" />
            </div>
            <ButtonLink href="/menu" variant="secondary">Full menu</ButtonLink>
          </div>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((d) => (
              <DishCard key={d.id} dish={d} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
