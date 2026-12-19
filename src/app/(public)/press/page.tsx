import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { PressPageContent } from "@/features/press/press-page-content";
import { getPressContent, getRestaurantProfile } from "@/features/public-content/server";

export const metadata: Metadata = pageMetadata({
  title: "Press & Media",
  description: "Press information for Ember & Oak — fact sheet, media contact, and verified coverage added by the owner.",
  path: "/press",
});

export default async function PressPage() {
  const [{ data: backendPress }, { data: restaurant, isSample }] = await Promise.all([
    getPressContent(),
    getRestaurantProfile(),
  ]);
  return (
    <PressPageContent backendPress={backendPress} restaurant={restaurant} isSample={isSample} />
  );
}
