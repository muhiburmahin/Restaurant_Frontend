import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LegalPage } from "@/features/legal/legal-page";
import { getLegalContent, getRestaurantProfile } from "@/features/public-content/server";
import { RESTAURANT } from "@/lib/constants/restaurant";

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description: "Booking, ordering, gift card and loyalty terms for Ember & Oak.",
  path: "/terms",
});

export default async function TermsPage() {
  const [legalRes, profileRes] = await Promise.allSettled([
    getLegalContent("terms"),
    getRestaurantProfile(),
  ]);
  const backendLegal = legalRes.status === "fulfilled" ? legalRes.value.data : null;
  const restaurant = profileRes.status === "fulfilled" ? profileRes.value.data : RESTAURANT;
  return (
    <LegalPage
      slotKey="terms"
      backendLegal={backendLegal}
      restaurant={restaurant}
      eyebrow="Legal"
      title="Terms of Service"
      line="The terms that apply when you book a table, order food, buy a gift card or join Ember Rewards."
      sibling={{ href: "/privacy", label: "Privacy Policy" }}
      sections={[
        {
          heading: "About these terms",
          body: ["The finished terms will name the contracting entity, when the contract forms (booking/order confirmation), and which version applies to your purchase."],
        },
        {
          heading: "Reservations, deposits and cancellations",
          body: [
            "Parties of 6 or more and the Chef's Counter carry a $25-per-guest deposit, pre-authorised at booking. Cancellation is free up to 24 hours before your slot; a no-show forfeits the deposit.",
            "The final terms will confirm these figures and cover running late, party-size changes and large-party/private-dining deposits (25% of the confirmed quote).",
          ],
        },
        {
          heading: "Ordering, prices and payment",
          body: ["Menu prices, tax (shown at checkout), delivery areas and fees, allergen responsibility, and what happens if an item sells out or a payment is declined. Sample tax in this demo is 8.875% — the live rate is owner-supplied."],
        },
        {
          heading: "Gift cards",
          body: ["Gift cards never expire, can be redeemed partially, and the remaining balance stays on the card. The final terms will cover lost cards, refunds and corporate orders."],
        },
        {
          heading: "Loyalty points",
          body: ["1 point per $1 on direct orders and dining in; 500 points = $25 off. The final terms will cover point expiry (24 months from last visit in this demo), tiers and programme changes."],
        },
        {
          heading: "Events and private hire",
          body: ["Ticket tiers, seat caps, waitlists, dietary notice (48 hours), minimum spends and room fees for private suites — final wording owner/legal-supplied."],
        },
        {
          heading: "Cookies and acceptable use",
          body: ["Use of this website, essential cookies for cart/booking/sign-in, and the cookie consent choices described in the Privacy Policy."],
        },
        {
          heading: "Liability and governing law",
          body: ["Limits of liability, allergen disclaimers, force majeure and the governing law/jurisdiction — entirely owner/legal-supplied for the restaurant's location."],
        },
        {
          heading: "Changes to these terms",
          body: ["How changes are announced and from when they apply. The published page will carry the real effective date and version in place of the placeholders above."],
        },
      ]}
    />
  );
}
