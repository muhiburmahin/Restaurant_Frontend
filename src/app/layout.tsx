import type { Metadata } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/shared/providers";
import { env } from "@/lib/env";
import { themeInitScript } from "@/lib/theme/init-script";
import { RESTAURANT } from "@/lib/constants/restaurant";
import "./global.css";

const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-playfair", display: "swap" });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });

const siteUrl = env.siteUrl;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Ember & Oak — Wood-fired restaurant", template: "%s · Ember & Oak" },
  description: "Wood-fired cooking in Downtown. Book a table, order direct with 0% marketplace commission, private dining, events and gift cards.",
  openGraph: {
    title: "Ember & Oak — Wood-fired restaurant",
    description: RESTAURANT.tagline,
    type: "website",
    url: "/",
    siteName: "Ember & Oak",
    locale: "en_US",
    images: [{ url: "/logo/og-image-1200x630.png", width: 1200, height: 630, alt: "Ember & Oak" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ember & Oak — Wood-fired restaurant",
    description: RESTAURANT.tagline,
    images: ["/logo/og-image-1200x630.png"],
  },
  icons: {
    icon: [
      { url: "/logo/favicon.svg", type: "image/svg+xml" },
      { url: "/logo/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/logo/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/logo/apple-touch-icon.png",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Restaurant",
  name: RESTAURANT.name,
  servesCuisine: "Wood-fired",
  telephone: RESTAURANT.phone,
  address: { "@type": "PostalAddress", streetAddress: RESTAURANT.address },
  acceptsReservations: true,
  aggregateRating: { "@type": "AggregateRating", ratingValue: RESTAURANT.averageRating, reviewCount: RESTAURANT.reviewCount },
};

export default function RootLayout({ children, modal }: { children: ReactNode; modal: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${playfair.variable} ${inter.variable}`}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript() }} />
        <Providers>
          {children}
          {modal}
        </Providers>
      </body>
    </html>
  );
}
