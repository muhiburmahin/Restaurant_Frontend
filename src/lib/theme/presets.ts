/**
 * Colour-grading presets. "ember-oak" light is the finalized design exactly
 * (Charcoal #14100B / Gold #C9A24B / Cream #F5EEDD) and stays the default.
 * Every preset ships light + dark token sets checked for WCAG AA pairs:
 * ink on background, accent-text on background, on-primary on primary,
 * on-dark on secondary. Admin can switch in Dashboard → Settings.
 */
export type ThemeMode = "light" | "dark" | "system";

/** Every CSS custom property a preset must define (exact, no loose index). */
export const THEME_TOKEN_KEYS = [
  "--color-primary", "--color-primary-hover", "--color-primary-on-dark",
  "--color-gold-text", "--color-secondary", "--color-secondary-soft",
  "--color-background", "--color-surface", "--color-surface-dark",
  "--color-ink", "--color-ink-muted", "--color-on-dark",
  "--color-on-primary", "--color-on-status", "--color-line",
  "--color-line-dark", "--color-success", "--color-warning",
  "--color-error", "--color-error-on-dark", "--color-info",
] as const;
export type ThemeTokenKey = (typeof THEME_TOKEN_KEYS)[number];
export type TokenMap = Record<ThemeTokenKey, string>;

export const THEME_PRESET_IDS = [
  "ember-oak", "midnight", "forest", "burgundy", "terracotta", "mono",
] as const;
export type ThemePresetId = (typeof THEME_PRESET_IDS)[number];

export function isThemePresetId(value: unknown): value is ThemePresetId {
  return THEME_PRESET_IDS.some((id) => id === value);
}
export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

export interface ThemePreset { id: ThemePresetId; name: string; description: string; light: TokenMap; dark: TokenMap }
/** presetId is the exact preset union; parsers validate with isThemePresetId. */
export interface CustomColours { primary: string; accent: string; background: string }
export interface ThemeChoice { presetId: ThemePresetId; mode: ThemeMode; custom: CustomColours | null }

export const DEFAULT_THEME: ThemeChoice = { presetId: "ember-oak", mode: "light", custom: null };
export const THEME_STORAGE_KEY = "ember-oak-theme-v1";

export const THEME_PRESETS: ThemePreset[] = [
  {
    "id": "ember-oak",
    "name": "Ember & Oak (default)",
    "description": "Charcoal / warm gold / cream \u2014 the finalized design.",
    "light": {
      "--color-primary": "#C9A24B",
      "--color-primary-hover": "#A9863A",
      "--color-primary-on-dark": "#C9A24B",
      "--color-gold-text": "#7A5A1E",
      "--color-secondary": "#14100B",
      "--color-secondary-soft": "#2A2118",
      "--color-background": "#F5EEDD",
      "--color-surface": "#EFE3C8",
      "--color-surface-dark": "#2A2118",
      "--color-ink": "#14100B",
      "--color-ink-muted": "#5C4A33",
      "--color-on-dark": "#F5EEDD",
      "--color-on-primary": "#14100B",
      "--color-on-status": "#FFFFFF",
      "--color-line": "#D8C9A3",
      "--color-line-dark": "#4A3B28",
      "--color-success": "#2F6B3E",
      "--color-warning": "#7D470C",
      "--color-error": "#9E3524",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#3A5A78"
    },
    "dark": {
      "--color-primary": "#C9A24B",
      "--color-primary-hover": "#D9B45F",
      "--color-primary-on-dark": "#C9A24B",
      "--color-gold-text": "#C9A24B",
      "--color-secondary": "#0E0B07",
      "--color-secondary-soft": "#2A2118",
      "--color-background": "#14100B",
      "--color-surface": "#241C12",
      "--color-surface-dark": "#2A2118",
      "--color-ink": "#F5EEDD",
      "--color-ink-muted": "#D8C9A3",
      "--color-on-dark": "#F5EEDD",
      "--color-on-primary": "#14100B",
      "--color-on-status": "#14100B",
      "--color-line": "#4A3B28",
      "--color-line-dark": "#4A3B28",
      "--color-success": "#7FB98E",
      "--color-warning": "#E0B36A",
      "--color-error": "#F0937E",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#9DB8D2"
    }
  },
  {
    "id": "midnight",
    "name": "Midnight",
    "description": "Deep navy / silver / mist.",
    "light": {
      "--color-primary": "#C0C8D4",
      "--color-primary-hover": "#A8B2C2",
      "--color-primary-on-dark": "#C0C8D4",
      "--color-gold-text": "#3D4E6B",
      "--color-secondary": "#0E1626",
      "--color-secondary-soft": "#1B2740",
      "--color-background": "#F2F4F8",
      "--color-surface": "#E2E8F2",
      "--color-surface-dark": "#1B2740",
      "--color-ink": "#101828",
      "--color-ink-muted": "#44506A",
      "--color-on-dark": "#EEF2F8",
      "--color-on-primary": "#0E1626",
      "--color-on-status": "#FFFFFF",
      "--color-line": "#C3CEDD",
      "--color-line-dark": "#33415E",
      "--color-success": "#2F6B3E",
      "--color-warning": "#7D470C",
      "--color-error": "#9E3524",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#3A5A78"
    },
    "dark": {
      "--color-primary": "#C0C8D4",
      "--color-primary-hover": "#D3DAE6",
      "--color-primary-on-dark": "#C0C8D4",
      "--color-gold-text": "#C0C8D4",
      "--color-secondary": "#080D18",
      "--color-secondary-soft": "#16203A",
      "--color-background": "#0B1120",
      "--color-surface": "#16203A",
      "--color-surface-dark": "#16203A",
      "--color-ink": "#E8EDF6",
      "--color-ink-muted": "#A9B6CC",
      "--color-on-dark": "#EEF2F8",
      "--color-on-primary": "#0E1626",
      "--color-on-status": "#0E1626",
      "--color-line": "#2A3852",
      "--color-line-dark": "#33415E",
      "--color-success": "#7FB98E",
      "--color-warning": "#E0B36A",
      "--color-error": "#F0937E",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#9DB8D2"
    }
  },
  {
    "id": "forest",
    "name": "Forest",
    "description": "Deep green / cream / brass.",
    "light": {
      "--color-primary": "#2E5E3F",
      "--color-primary-hover": "#234A31",
      "--color-primary-on-dark": "#7FB98E",
      "--color-gold-text": "#245133",
      "--color-secondary": "#12261A",
      "--color-secondary-soft": "#1E3A28",
      "--color-background": "#F6F1E3",
      "--color-surface": "#E9E2CC",
      "--color-surface-dark": "#1E3A28",
      "--color-ink": "#14231A",
      "--color-ink-muted": "#46584C",
      "--color-on-dark": "#F6F1E3",
      "--color-on-primary": "#F7F3E6",
      "--color-on-status": "#FFFFFF",
      "--color-line": "#CFC5A6",
      "--color-line-dark": "#35503F",
      "--color-success": "#2F6B3E",
      "--color-warning": "#7D470C",
      "--color-error": "#9E3524",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#3A5A78"
    },
    "dark": {
      "--color-primary": "#7FB98E",
      "--color-primary-hover": "#93C9A2",
      "--color-primary-on-dark": "#7FB98E",
      "--color-gold-text": "#9CC5A5",
      "--color-secondary": "#0A1710",
      "--color-secondary-soft": "#1A2E21",
      "--color-background": "#0E1D14",
      "--color-surface": "#1A2E21",
      "--color-surface-dark": "#1A2E21",
      "--color-ink": "#EDF3E8",
      "--color-ink-muted": "#B4C4B2",
      "--color-on-dark": "#EDF3E8",
      "--color-on-primary": "#0E1D14",
      "--color-on-status": "#0E1D14",
      "--color-line": "#35503F",
      "--color-line-dark": "#35503F",
      "--color-success": "#9CC5A5",
      "--color-warning": "#E0B36A",
      "--color-error": "#F0937E",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#9DB8D2"
    }
  },
  {
    "id": "burgundy",
    "name": "Burgundy",
    "description": "Burgundy / rose gold / blush cream.",
    "light": {
      "--color-primary": "#B76E79",
      "--color-primary-hover": "#9E5763",
      "--color-primary-on-dark": "#D08A96",
      "--color-gold-text": "#7E3542",
      "--color-secondary": "#2B1016",
      "--color-secondary-soft": "#421C25",
      "--color-background": "#FAF1EC",
      "--color-surface": "#F1DFD8",
      "--color-surface-dark": "#421C25",
      "--color-ink": "#2B141A",
      "--color-ink-muted": "#66434C",
      "--color-on-dark": "#FAF1EC",
      "--color-on-primary": "#2B1016",
      "--color-on-status": "#FFFFFF",
      "--color-line": "#DEC3BC",
      "--color-line-dark": "#5C3038",
      "--color-success": "#2F6B3E",
      "--color-warning": "#7D470C",
      "--color-error": "#9E3524",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#3A5A78"
    },
    "dark": {
      "--color-primary": "#D08A96",
      "--color-primary-hover": "#DE9CA7",
      "--color-primary-on-dark": "#D08A96",
      "--color-gold-text": "#E3A6B0",
      "--color-secondary": "#16080C",
      "--color-secondary-soft": "#33161E",
      "--color-background": "#1E0B10",
      "--color-surface": "#33161E",
      "--color-surface-dark": "#33161E",
      "--color-ink": "#F7E8EA",
      "--color-ink-muted": "#D3AEB6",
      "--color-on-dark": "#F7E8EA",
      "--color-on-primary": "#1E0B10",
      "--color-on-status": "#1E0B10",
      "--color-line": "#5C3038",
      "--color-line-dark": "#5C3038",
      "--color-success": "#7FB98E",
      "--color-warning": "#E0B36A",
      "--color-error": "#F0937E",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#9DB8D2"
    }
  },
  {
    "id": "terracotta",
    "name": "Terracotta",
    "description": "Terracotta / olive / sand.",
    "light": {
      "--color-primary": "#D97742",
      "--color-primary-hover": "#C05621",
      "--color-primary-on-dark": "#E08A52",
      "--color-gold-text": "#8F3A16",
      "--color-secondary": "#2D1B12",
      "--color-secondary-soft": "#453022",
      "--color-background": "#FAF0E6",
      "--color-surface": "#F0DEC9",
      "--color-surface-dark": "#453022",
      "--color-ink": "#2D1B12",
      "--color-ink-muted": "#6B4A38",
      "--color-on-dark": "#FAF0E6",
      "--color-on-primary": "#2D1B12",
      "--color-on-status": "#FFFFFF",
      "--color-line": "#DFC4A8",
      "--color-line-dark": "#5F4230",
      "--color-success": "#2F6B3E",
      "--color-warning": "#7D470C",
      "--color-error": "#9E3524",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#3A5A78"
    },
    "dark": {
      "--color-primary": "#E08A52",
      "--color-primary-hover": "#EA9C68",
      "--color-primary-on-dark": "#E08A52",
      "--color-gold-text": "#E8A06A",
      "--color-secondary": "#1C110B",
      "--color-secondary-soft": "#38261A",
      "--color-background": "#241610",
      "--color-surface": "#38261A",
      "--color-surface-dark": "#38261A",
      "--color-ink": "#F7EADF",
      "--color-ink-muted": "#D9BBA6",
      "--color-on-dark": "#F7EADF",
      "--color-on-primary": "#241610",
      "--color-on-status": "#241610",
      "--color-line": "#5F4230",
      "--color-line-dark": "#5F4230",
      "--color-success": "#8FBE7A",
      "--color-warning": "#E0B36A",
      "--color-error": "#F0937E",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#9DB8D2"
    }
  },
  {
    "id": "mono",
    "name": "Mono",
    "description": "Charcoal / white / stone.",
    "light": {
      "--color-primary": "#262626",
      "--color-primary-hover": "#000000",
      "--color-primary-on-dark": "#E5E5E0",
      "--color-gold-text": "#262626",
      "--color-secondary": "#111111",
      "--color-secondary-soft": "#262626",
      "--color-background": "#FAFAF7",
      "--color-surface": "#ECECE6",
      "--color-surface-dark": "#262626",
      "--color-ink": "#111111",
      "--color-ink-muted": "#4D4D4D",
      "--color-on-dark": "#FAFAF7",
      "--color-on-primary": "#FAFAF7",
      "--color-on-status": "#FFFFFF",
      "--color-line": "#D4D4CC",
      "--color-line-dark": "#404040",
      "--color-success": "#2F6B3E",
      "--color-warning": "#7D470C",
      "--color-error": "#9E3524",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#3A5A78"
    },
    "dark": {
      "--color-primary": "#E5E5E0",
      "--color-primary-hover": "#FFFFFF",
      "--color-primary-on-dark": "#E5E5E0",
      "--color-gold-text": "#F5F5F0",
      "--color-secondary": "#0A0A0A",
      "--color-secondary-soft": "#262626",
      "--color-background": "#111111",
      "--color-surface": "#262626",
      "--color-surface-dark": "#262626",
      "--color-ink": "#F5F5F0",
      "--color-ink-muted": "#C9C9C2",
      "--color-on-dark": "#F5F5F0",
      "--color-on-primary": "#111111",
      "--color-on-status": "#111111",
      "--color-line": "#404040",
      "--color-line-dark": "#404040",
      "--color-success": "#7FB98E",
      "--color-warning": "#E0B36A",
      "--color-error": "#F0937E",
      "--color-error-on-dark": "#F0937E",
      "--color-info": "#9DB8D2"
    }
  }
];

export function resolveTokens(choice: ThemeChoice, systemDark: boolean): { tokens: TokenMap; resolved: "light" | "dark" } {
  const preset = THEME_PRESETS.find((p) => p.id === choice.presetId) ?? THEME_PRESETS[0];
  const resolved = choice.mode === "system" ? (systemDark ? "dark" : "light") : choice.mode;
  const tokens = { ...preset[resolved] };
  if (choice.custom) {
    tokens["--color-primary"] = choice.custom.primary;
    tokens["--color-gold-text"] = choice.custom.accent;
    tokens["--color-background"] = choice.custom.background;
  }
  return { tokens, resolved };
}
