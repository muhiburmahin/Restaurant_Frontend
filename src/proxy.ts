import { NextResponse, type NextRequest } from "next/server";

/**
 * Legacy route redirects (Next.js 16 proxy convention, formerly middleware):
 * /admin/* -> /dashboard/*, /story -> /about, /visit -> /contact.
 * Fixed internal map only — no user-supplied destination, so no open redirect.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const map: ReadonlyArray<readonly [string, string]> = [
    ["/admin/menu", "/dashboard/menu-management"],
    ["/admin", "/dashboard"],
    ["/story", "/about"],
    ["/visit", "/contact"],
  ];
  for (const [from, to] of map) {
    if (pathname === from || pathname.startsWith(`${from}/`)) {
      const url = request.nextUrl.clone();
      url.pathname = to + pathname.slice(from.length);
      return NextResponse.redirect(url, 308);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/story/:path*", "/visit/:path*"],
};
