import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
export default function robots(): MetadataRoute.Robots {
  const base = env.siteUrl;
  return { rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/account", "/staff", "/newsletter", "/track"] }, sitemap: `${base}/sitemap.xml` };
}
