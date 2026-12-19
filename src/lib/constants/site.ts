import { env } from "@/lib/env";

export const SITE = {
  name: "Ember & Oak",
  url: env.siteUrl,
  // Empty = demo mode (labelled sample data); see src/lib/api/config.ts.
  apiBaseUrl: env.apiBaseUrl ?? "",
} as const;
