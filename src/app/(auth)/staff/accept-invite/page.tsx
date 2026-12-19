import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffAcceptInvite } from "@/features/account/token-pages";

// Emailed single-use token link: never indexed, never in the sitemap.
export const metadata: Metadata = {
  title: "Accept staff invitation",
  robots: { index: false, follow: false },
};

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<p role="status" className="py-8 text-center text-ink-muted">Loading invitation…</p>}>
      <StaffAcceptInvite />
    </Suspense>
  );
}
