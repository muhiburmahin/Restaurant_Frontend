import type { Metadata } from "next";
import type { ReactNode } from "react";

// The page is a client component, so its metadata lives here (batch38:
// auth pages previously inherited the homepage title/description and
// the token pages were indexable).
export const metadata: Metadata = { title: "Reset your password", description: "Reset your Ember & Oak account password.", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
