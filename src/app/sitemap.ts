import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { DISHES } from "@/lib/sample/menu";
import { GALLERY } from "@/lib/sample/gallery";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = env.siteUrl;
  const routes = ["", "/menu", "/reservations", "/waitlist", "/gift-cards", "/about",
    "/gallery", "/private-dining", "/events", "/catering", "/contact", "/loyalty", "/careers",
    "/press", "/faq", "/owner-roi", "/privacy", "/terms", "/login", "/register"];
  return [
    ...routes.map((r) => ({ url: `${base}${r}`, changeFrequency: "weekly" as const, priority: r === "" ? 1 : 0.8 })),
    ...DISHES.map((d) => ({ url: `${base}/menu/${d.slug}`, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...GALLERY.map((g) => ({ url: `${base}/gallery/${g.id}`, changeFrequency: "monthly" as const, priority: 0.4 })),
  ];
}
