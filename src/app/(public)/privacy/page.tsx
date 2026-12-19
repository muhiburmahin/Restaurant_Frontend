import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LegalPage } from "@/features/legal/legal-page";
import { getLegalContent, getRestaurantProfile } from "@/features/public-content/server";
import { RESTAURANT } from "@/lib/constants/restaurant";

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description: "How Ember & Oak collects, uses and protects your personal data when you book, order or enquire.",
  path: "/privacy",
});

export default async function PrivacyPage() {
  const [legalRes, profileRes] = await Promise.allSettled([
    getLegalContent("privacy"),
    getRestaurantProfile(),
  ]);
  const backendLegal = legalRes.status === "fulfilled" ? legalRes.value.data : null;
  const restaurant = profileRes.status === "fulfilled" ? profileRes.value.data : RESTAURANT;
  return (
    <LegalPage
      slotKey="privacy"
      backendLegal={backendLegal}
      restaurant={restaurant}
      eyebrow="Legal"
      title="Privacy Policy"
      line="How we collect, use and protect the personal data you share when you book, order or join Ember Rewards."
      sibling={{ href: "/terms", label: "Terms of Service" }}
      sections={[
        {
          heading: "Who we are",
          body: ["The finished policy will name the data controller (the restaurant's legal entity), its registered address and the contact for privacy questions."],
        },
        {
          heading: "What we collect",
          body: [
            "Booking and order details (name, phone, email if you give it), loyalty membership details, enquiry messages, and technical data such as device and browser information.",
            "The final text will list each category precisely, including what is optional and what happens if you leave it blank.",
          ],
        },
        {
          heading: "Why we use it",
          body: ["To take and manage reservations and orders, run the loyalty programme, reply to enquiries, prevent fraud, and — only with your consent — send marketing. The final policy will state the lawful basis for each use."],
        },
        {
          heading: "Cookies",
          body: [
            "This site uses essential cookies to keep your cart, booking and sign-in working. Any analytics or marketing cookies will be listed here by name and purpose, with a consent choice before they are set.",
            "The cookie table and consent wording are owner/legal-supplied with the final policy.",
          ],
        },
        {
          heading: "Who we share it with",
          body: ["Payment providers, booking/order platform providers and delivery partners where needed to fulfil your order — never sold. The final policy will name the categories of processors and any international transfers."],
        },
        {
          heading: "How long we keep it",
          body: ["Retention periods for bookings, orders, loyalty accounts and enquiries will be stated here, including what is anonymised for reporting."],
        },
        {
          heading: "Your rights",
          body: ["Access, correction, deletion, portability and objection rights, how to exercise them, and how to complain to the relevant regulator — final wording depends on the restaurant's jurisdiction and is owner/legal-supplied."],
        },
        {
          heading: "Changes to this policy",
          body: ["How updates are announced, the effective date and version history. The published page will carry the real effective date in place of the placeholder above."],
        },
      ]}
    />
  );
}
