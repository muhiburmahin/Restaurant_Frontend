import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// The page is a client component, so its metadata lives here (batch38:
// auth pages previously inherited the homepage title/description and
// the token pages were indexable).
export const metadata: Metadata = pageMetadata({ title: "Sign in", description: "Sign in to Ember & Oak to see your bookings, orders, gift cards and Ember Rewards points.", path: "/login" });

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
