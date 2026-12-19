import { apiRequest } from "@/lib/api/client";
import {
  THEME_PRESETS, type CustomColours, type ThemeChoice, type ThemePresetId,
  type TokenMap,
} from "@/lib/theme/presets";
import { lookup, rec, str } from "./api";

/**
 * Theme wiring (settings colour grading).
 *
 * Backend theme is site-wide: GET /public/theme, PUT /admin/theme
 * (full 7 colours + heading/body fonts), POST /admin/theme/preset/:key
 * (charcoal-gold | deep-green-gold | navy-copper | burgundy-cream |
 * slate-amber | forest-brass). The frontend light/dark/system *mode*
 * has no backend counterpart and stays per-device in localStorage —
 * only the preset/custom colours are saved site-wide.
 *
 * Frontend presets with a backend twin use the preset endpoint;
 * terracotta and mono have no backend preset, so their light tokens
 * are sent as a full custom theme body instead.
 */
/** Backend preset keys (POST /admin/theme/preset/:key). */
export type BackendPresetKey =
  | "charcoal-gold" | "deep-green-gold" | "navy-copper"
  | "burgundy-cream" | "slate-amber" | "forest-brass";

export const FRONTEND_TO_BACKEND_PRESET:
  Partial<Record<ThemePresetId, BackendPresetKey>> = {
  "ember-oak": "charcoal-gold",
  midnight: "navy-copper",
  forest: "forest-brass",
  burgundy: "burgundy-cream",
};

export const BACKEND_TO_FRONTEND_PRESET:
  Record<BackendPresetKey, ThemePresetId> = {
  "charcoal-gold": "ember-oak",
  "deep-green-gold": "forest",
  "forest-brass": "forest",
  "navy-copper": "midnight",
  "burgundy-cream": "burgundy",
  "slate-amber": "mono",
};

export interface BackendThemeBody {
  primary: string; secondary: string; accent: string; background: string;
  surface: string; text: string; mutedText: string;
  headingFont: string; bodyFont: string;
}

const hex = (v: string, fallback: string): string => {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(v.trim());
  return m ? `#${m[1].toUpperCase()}` : fallback;
};

/**
 * Frontend tokens -> backend theme. Backend roles: primary = dark
 * brand surface, secondary = metallic accent, accent = highlight.
 * Frontend roles: --color-secondary is the dark surface,
 * --color-primary the metallic gold, --color-gold-text accent text.
 */
export function themeBodyFromTokens(
  tokens: TokenMap,
  custom: CustomColours | null,
): BackendThemeBody {
  return {
    primary: hex(tokens["--color-secondary"], "#14100B"),
    secondary: hex(custom?.primary ?? tokens["--color-primary"], "#C9A24B"),
    accent: hex(custom?.accent ?? tokens["--color-gold-text"], "#7A5A1E"),
    background: hex(custom?.background ?? tokens["--color-background"], "#F5EEDD"),
    surface: hex(tokens["--color-surface"], "#FFF9EC"),
    text: hex(tokens["--color-ink"], "#211A12"),
    mutedText: hex(tokens["--color-ink-muted"], "#6F6152"),
    headingFont: "Playfair Display",
    bodyFont: "Inter",
  };
}

export function customThemeBody(choice: ThemeChoice): BackendThemeBody {
  const preset = THEME_PRESETS.find((p) => p.id === choice.presetId) ?? THEME_PRESETS[0];
  return themeBodyFromTokens(preset.light, choice.custom);
}

/** Backend active theme -> frontend choice (mode stays local). */
export function mapPublicTheme(
  data: unknown,
  mode: ThemeChoice["mode"],
): ThemeChoice | null {
  const active = rec(rec(data).active);
  if (!Object.keys(active).length) return null;
  const presetId = lookup(BACKEND_TO_FRONTEND_PRESET, str(active.presetKey));
  if (presetId) return { presetId, mode, custom: null };
  return {
    presetId: "ember-oak",
    mode,
    custom: {
      primary: hex(str(active.secondary), "#C9A24B"),
      accent: hex(str(active.accent), "#7A5A1E"),
      background: hex(str(active.background), "#F5EEDD"),
    },
  };
}

export async function fetchPublicTheme(
  mode: ThemeChoice["mode"],
): Promise<{ choice: ThemeChoice | null; isSample: boolean }> {
  const { data, isSample } = await apiRequest<unknown>(
    "GET", "/api/v1/public/theme", undefined, null, { auth: false });
  return { choice: isSample ? null : mapPublicTheme(data, mode), isSample };
}

/**
 * Save a grading choice site-wide. Demo mode returns isSample and the
 * caller keeps the local (per-device) choice only. Configured mode
 * throws on failure so the caller can revert the local preview.
 */
export async function applyThemeChoice(
  choice: ThemeChoice,
): Promise<{ isSample: boolean }> {
  const backendKey = choice.custom
    ? undefined
    : lookup(FRONTEND_TO_BACKEND_PRESET, choice.presetId);
  if (backendKey) {
    const { isSample } = await apiRequest(
      "POST", `/api/v1/admin/theme/preset/${encodeURIComponent(backendKey)}`,
      undefined, { ok: true }, { auth: true });
    return { isSample };
  }
  const { isSample } = await apiRequest(
    "PUT", "/api/v1/admin/theme", customThemeBody(choice), { ok: true }, { auth: true });
  return { isSample };
}
