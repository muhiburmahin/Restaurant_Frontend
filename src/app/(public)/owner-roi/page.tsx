import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { RoiCalculator } from "@/features/owner-roi/roi-calculator";
import { PageHero } from "@/features/public-content/shared";

export const metadata: Metadata = pageMetadata({
  title: "Owner ROI Calculator",
  description: "What could shifting marketplace orders direct save your restaurant? Honest maths with your own numbers — no invented prices, no guaranteed savings.",
  path: "/owner-roi",
});

export default function OwnerRoiPage() {
  return (
    <>
      <PageHero eyebrow="For restaurant owners" title="The commission maths, honestly"
        line="Marketplaces charge for every order. Your own website takes direct orders at 0% marketplace commission. Put in your numbers and see what shifting could save — including when the answer is nothing." />
      <section className="container-x py-14 sm:py-20">
        <RoiCalculator />
      </section>
    </>
  );
}
