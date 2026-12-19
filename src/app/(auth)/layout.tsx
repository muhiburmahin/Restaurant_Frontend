import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" tabIndex={-1} className="on-dark flex min-h-dvh flex-col items-center justify-center bg-secondary px-5 py-12 outline-none">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:font-semibold focus:text-on-primary">
        Skip to content
      </a>
      <Link href="/" aria-label="Ember & Oak home" className="on-dark mb-8">
        <Image src="/logo/logo-light.svg" alt="Ember & Oak" width={190} height={52} className="h-11 w-auto" loading="eager" />
      </Link>
      <div className="auth-card w-full max-w-md rounded-lg bg-background p-7 shadow-lg sm:p-9">{children}</div>
      <Link href="/" className="on-dark mt-6 flex min-h-11 items-center text-on-dark/80 underline-offset-4 hover:text-primary-on-dark hover:underline">
        Continue as guest — no account needed to book or order
      </Link>
    </main>
  );
}
