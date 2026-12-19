import type { Metadata } from "next";
import { Suspense } from "react";
import { NewsletterTokenPage } from "@/features/account/token-pages";

// Emailed token link: never indexed, never in the sitemap. The page
// itself does not unsubscribe anyone — only the button click POSTs,
// so email link prefetchers cannot unsubscribe the reader.
export const metadata: Metadata = {
  title: "Unsubscribe from newsletter",
  robots: { index: false, follow: false },
};

export default function NewsletterUnsubscribePage() {
  return (
    <Suspense fallback={<p role="status" className="py-8 text-center text-ink-muted">Loading…</p>}>
      <NewsletterTokenPage kind="unsubscribe" />
    </Suspense>
  );
}
