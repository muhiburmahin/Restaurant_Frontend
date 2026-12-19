"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { makeQueryClient } from "@/lib/query/client";

/**
 * TanStack Query is scoped to the routes that actually use it (currently
 * /menu via MenuBrowser) instead of the root layout, so every other page
 * does not download the query runtime. Wrap a route in this provider when
 * a feature there starts using useQuery/useMutation.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
