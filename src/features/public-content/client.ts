"use client";
import { useEffect, useState } from "react";
import { apiGet, isBackendConfigured } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { THEME_PRESETS } from "@/lib/theme/presets";
import {
  mapRestaurantProfile, mapSiteTheme,
  type RestaurantProfile, type SiteTheme,
} from "./mappers";

/**
 * Browser-side public reads for the site chrome (navbar/footer), which
 * renders outside the scoped pages and so cannot receive server data
 * unless the shell passes it as a prop. Demo mode never fetches and
 * the design constants stay, sample-labelled where the UI badges them.
 * With a backend configured, a failed read keeps the constants rather
 * than breaking every page's chrome; the error is exposed to callers
 * and logged, never presented as live data.
 */

let restaurantPromise: Promise<RestaurantProfile> | null = null;

function fetchRestaurantProfile(): Promise<RestaurantProfile> {
  restaurantPromise ??= apiGet<unknown>(ENDPOINTS.restaurant, null)
    .then(({ data }) => mapRestaurantProfile(data))
    .catch((error: unknown) => {
      restaurantPromise = null; // allow a later mount to retry
      throw error;
    });
  return restaurantPromise;
}

export interface PublicRestaurantState {
  restaurant: RestaurantProfile;
  isSample: boolean;
  error: Error | null;
}

/**
 * Restaurant profile for navbar/footer. An explicit prop (server data
 * passed by the shell) wins and skips the fetch; otherwise one shared
 * client fetch serves both components.
 */
export function usePublicRestaurant(
  prop?: RestaurantProfile,
): PublicRestaurantState {
  const [state, setState] = useState<PublicRestaurantState>({
    restaurant: prop ?? RESTAURANT,
    isSample: !prop,
    error: null,
  });

  useEffect(() => {
    if (prop || !isBackendConfigured()) return;
    let live = true;
    fetchRestaurantProfile()
      .then((restaurant) => {
        if (live) setState({ restaurant, isSample: false, error: null });
      })
      .catch((error: unknown) => {
        console.warn("Restaurant profile fetch failed; showing sample constants.", error);
        if (live) {
          setState({
            restaurant: RESTAURANT, isSample: true,
            error: error instanceof Error ? error : new Error("Restaurant profile fetch failed."),
          });
        }
      });
    return () => { live = false; };
  }, [prop]);

  return prop ? { restaurant: prop, isSample: false, error: null } : state;
}

/* ------------------------------ site theme ----------------------------- */

function applySiteTheme(theme: SiteTheme) {
  const root = document.documentElement;
  const dark = root.dataset.theme === "dark";
  const preset = theme.presetId
    ? THEME_PRESETS.find((p) => p.id === theme.presetId)
    : undefined;
  if (preset) {
    for (const [k, v] of Object.entries(dark ? preset.dark : preset.light)) {
      root.style.setProperty(k, v);
    }
    root.dataset.preset = preset.id;
  } else if (!dark) {
    // Custom backend colours are a light palette; dark mode keeps the
    // local preset's designed dark tokens (mode stays per-device).
    for (const [k, v] of Object.entries(theme.lightOverrides)) {
      root.style.setProperty(k, v);
    }
    root.dataset.preset = "site-custom";
  }
  // Only Playfair Display / Inter are loaded by the app; other admin
  // font choices apply as a named stack with serif/sans fallbacks.
  if (theme.headingFont) {
    root.style.setProperty(
      "--font-playfair",
      theme.headingFont === "Playfair Display"
        ? ""
        : `"${theme.headingFont}", Georgia, serif`,
    );
  }
  if (theme.bodyFont) {
    root.style.setProperty(
      "--font-inter",
      theme.bodyFont === "Inter" ? "" : `"${theme.bodyFont}", system-ui, sans-serif`,
    );
  }
  root.dataset.siteTheme = theme.version !== null ? String(theme.version) : "active";
}

let themePromise: Promise<SiteTheme | null> | null = null;

/**
 * GET /public/theme on load (configured mode only) and apply the site
 * theme. The per-device light/dark/system mode still works: a mode
 * toggle re-applies the site tokens for the new mode. In demo mode
 * nothing is fetched and the local preset choice rules, as before.
 * Mounted once from the navbar (present on every public page).
 */
export function useSiteThemeSync(): void {
  useEffect(() => {
    if (!isBackendConfigured()) return;
    let observer: MutationObserver | null = null;
    let live = true;
    themePromise ??= apiGet<unknown>(ENDPOINTS.theme, null)
      .then(({ data }) => mapSiteTheme(data))
      .catch((error: unknown) => {
        themePromise = null;
        throw error;
      });
    themePromise
      .then((theme) => {
        if (!live || !theme) return;
        applySiteTheme(theme);
        // ThemeProvider rewrites tokens on mode toggle; re-apply the
        // site theme for the new mode whenever data-theme flips.
        let lastMode = document.documentElement.dataset.theme;
        observer = new MutationObserver(() => {
          const mode = document.documentElement.dataset.theme;
          if (mode !== lastMode) {
            lastMode = mode;
            applySiteTheme(theme);
          }
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme"],
        });
      })
      .catch((error: unknown) => {
        console.warn("Site theme fetch failed; keeping the local theme.", error);
        document.documentElement.dataset.siteTheme = "error";
      });
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, []);
}
