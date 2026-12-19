import { notFound } from "next/navigation";
import { DishDetail } from "@/features/menu/dish-detail";
import { getDish } from "@/lib/api";
import { ModalRoute } from "./modal-route";

export default async function DishModalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: dish } = await getDish(slug);
  if (!dish) notFound();
  return (
    <ModalRoute title={dish.name}>
      <DishDetail dish={dish} />
    </ModalRoute>
  );
}
