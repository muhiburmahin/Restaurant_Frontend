import { isRecord } from "@/lib/guards";
import {
  DEFAULT_THEME, isThemeMode, isThemePresetId,
  type CustomColours, type ThemeChoice,
} from "./presets";

/**
 * Per-device theme mode (docs/api-contract.md, backend-missing #3):
 * the backend theme is site-wide (preset/custom colours via
 * GET /public/theme + PUT /admin/theme) and account preferences have
 * no theme field, so light/dark/system mode is per-device
 * localStorage by design. This parser is the guard against silent
 * loss/corruption: a stored choice is validated field by field, an
 * invalid mode/preset/custom falls back to that field's default
 * (never discarding a valid mode because another field is stale),
 * and unparseable storage yields the default theme.
 */
const HEX = /^#[0-9a-fA-F]{3,8}$/;

function parseCustom(value: unknown): CustomColours | null {
  if (!isRecord(value)) return null;
  const c = value;
  const primary = typeof c.primary === "string" ? c.primary : "";
  const accent = typeof c.accent === "string" ? c.accent : "";
  const background = typeof c.background === "string" ? c.background : "";
  return HEX.test(primary) && HEX.test(accent) && HEX.test(background)
    ? { primary, accent, background }
    : null;
}

export function parseThemeChoice(raw: string | null): ThemeChoice {
  if (!raw) return { ...DEFAULT_THEME };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_THEME };
  }
  if (!isRecord(data)) return { ...DEFAULT_THEME };
  return {
    presetId: isThemePresetId(data.presetId)
      ? data.presetId
      : DEFAULT_THEME.presetId,
    mode: isThemeMode(data.mode) ? data.mode : DEFAULT_THEME.mode,
    custom: parseCustom(data.custom),
  };
}
