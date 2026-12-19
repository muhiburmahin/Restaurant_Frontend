import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/errors";

/**
 * TanStack Query defaults: 60s stale, 5min gc, no retry on permanent 4xx
 * (retrying a 400/401/404 only burns server cost), max 2 retries otherwise.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}
/** Query keys are readonly tuples so cache identity cannot be mutated. */
export const queryKeys = {
  menuItems: ["menu", "items"] as const,
  menuCategories: ["menu", "categories"] as const,
  reservations: ["reservations"] as const,
  orders: ["orders"] as const,
  dashboardStats: ["dashboard", "stats"] as const,
};

export type QueryKey =
  (typeof queryKeys)[keyof typeof queryKeys];
