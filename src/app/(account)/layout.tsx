import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PublicShell } from "@/components/layouts/public-shell";

// Account is private: noindex here as well as robots.txt disallow, and
// its own title instead of the inherited homepage one (batch38).
export const metadata: Metadata = {
  title: "Your account",
  description: "Your Ember & Oak bookings, orders, gift cards and Ember Rewards points.",
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
