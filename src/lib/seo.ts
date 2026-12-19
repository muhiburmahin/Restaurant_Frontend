import type { Metadata } from "next";

/**
 * Single source for per-page SEO metadata (batch38 audit): every public
 * page previously inherited the root OpenGraph title/description (so a
 * shared /menu link previewed as the homepage) and had no canonical.
 * This helper pins title, description, canonical, OG and Twitter card
 * to the page itself; the root layout still supplies metadataBase and
 * the default OG image.
 */
export function pageMetadata({
  title,
  description,
  path,
  noIndex = false,
}: {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}): Metadata {
  const fullTitle = `${title} \u00b7 Ember & Oak`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: fullTitle, description, url: path, siteName: "Ember & Oak", type: "website" },
    twitter: { card: "summary_large_image", title: fullTitle, description },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}
