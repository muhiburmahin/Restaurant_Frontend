import type { Metadata } from "next";
import { Suspense } from "react";
import { NewsletterTokenPage } from "@/features/account/token-pages";

// Emailed token link: never indexed, never in the sitemap. The page
// itself does not confirm anything — only the button click POSTs.
export const metadata: Metadata = {
  title: "Confirm newsletter subscription",
  robots: { index: false, follow: false },
};

export default function NewsletterConfirmPage() {
  return (
    <Suspense fallback={<p role="status" className="py-8 text-center text-ink-muted">Loading…</p>}>
      <NewsletterTokenPage kind="confirm" />
    </Suspense>
  );
}
