import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

// The page is a client component, so its metadata lives here (batch38:
// auth pages previously inherited the homepage title/description and
// the token pages were indexable).
export const metadata: Metadata = pageMetadata({ title: "Create your account", description: "Create a free Ember & Oak account for faster booking, order tracking and Ember Rewards points.", path: "/register" });

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
