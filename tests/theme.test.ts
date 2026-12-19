import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/theme/contrast";
import { DEFAULT_THEME, THEME_PRESETS, resolveTokens } from "@/lib/theme/presets";

describe("colour grading presets", () => {
  it("default is finalized Ember & Oak design", () => {
    expect(DEFAULT_THEME).toEqual({ presetId: "ember-oak", mode: "light", custom: null });
    const { tokens } = resolveTokens(DEFAULT_THEME, false);
    expect(tokens["--color-secondary"]).toBe("#14100B");
    expect(tokens["--color-primary"]).toBe("#C9A24B");
    expect(tokens["--color-background"]).toBe("#F5EEDD");
    expect(tokens["--color-gold-text"]).toBe("#7A5A1E");
  });
  it("has at least 6 presets, each light+dark AA on key pairs", () => {
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of THEME_PRESETS) {
      for (const mode of ["light", "dark"] as const) {
        const t = preset[mode];
        expect(contrastRatio(t["--color-ink"], t["--color-background"]), `${preset.id}/${mode} ink`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-gold-text"], t["--color-background"]), `${preset.id}/${mode} accent`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-on-primary"], t["--color-primary"]), `${preset.id}/${mode} button`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-on-dark"], t["--color-secondary"]), `${preset.id}/${mode} header`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-primary-on-dark"], t["--color-secondary"]), `${preset.id}/${mode} accent-on-dark`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-primary-on-dark"], t["--color-secondary-soft"]), `${preset.id}/${mode} accent-on-dark-soft`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-error-on-dark"], t["--color-secondary"]), `${preset.id}/${mode} error-on-dark`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["--color-error-on-dark"], t["--color-secondary-soft"]), `${preset.id}/${mode} error-on-dark-soft`).toBeGreaterThanOrEqual(4.5);
        // Placeholder text renders at full ink-muted on surface inputs.
        expect(contrastRatio(t["--color-ink-muted"], t["--color-surface"]), `${preset.id}/${mode} placeholder`).toBeGreaterThanOrEqual(4.5);
        for (const status of ["--color-success", "--color-warning", "--color-error"] as const) {
          expect(contrastRatio(t["--color-on-status"], t[status]), `${preset.id}/${mode} on-status/${status}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
  it("system mode follows OS preference", () => {
    expect(resolveTokens({ presetId: "ember-oak", mode: "system", custom: null }, true).resolved).toBe("dark");
    expect(resolveTokens({ presetId: "ember-oak", mode: "system", custom: null }, false).resolved).toBe("light");
  });
});
