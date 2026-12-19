import type { ReactNode } from "react";
import { CartDrawerLazy } from "@/features/cart/cart-drawer-lazy";
import { Footer } from "@/components/shared/footer";
import { BackToTop } from "@/components/shared/motion";
import { Navbar } from "@/components/shared/navbar";
import { StickyBar } from "@/components/shared/sticky-bar";
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:font-semibold focus:text-on-primary">
        Skip to content
      </a>
      <Navbar />
      <main id="main" tabIndex={-1} className="eo-page-enter pb-16 outline-none focus-visible:shadow-none sm:pb-0">{children}</main>
      <Footer />
      <StickyBar />
      <BackToTop />
      <CartDrawerLazy />
    </>
  );
}
