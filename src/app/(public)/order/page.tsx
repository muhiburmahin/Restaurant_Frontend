import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { CheckoutForm } from "@/features/checkout/checkout-form";

export const metadata: Metadata = pageMetadata({
  title: "Checkout",
  description: "Complete your Ember & Oak order — guest checkout for pickup or delivery, promo, gift card and points stacking, and a tip that goes 100% to the team.",
  path: "/order",
  noIndex: true,
});

export default function OrderPage() {
  return (
    <>
      <section className="on-dark bg-secondary py-12 text-on-dark sm:py-14">
        <div className="container-x">
          <p className="eyebrow">Order direct · 0% marketplace commission</p>
          <h1 className="mt-2 font-display text-4xl font-semibold leading-tight sm:text-5xl">
            Checkout
          </h1>
          <p className="mt-3 max-w-2xl text-lg text-on-dark/80">
            A minute, no account. We text your confirmation to the phone number below.
          </p>
        </div>
      </section>
      <div className="container-x py-10 sm:py-14">
        <CheckoutForm />
      </div>
    </>
  );
}
