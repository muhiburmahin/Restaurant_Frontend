"use client";
import { Check, RotateCcw, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { useTheme } from "@/components/shared/theme-provider";
import { useToast } from "@/components/ui/toast";
import { errMessage, isBackendConfigured } from "@/features/operations/api";
import { applyThemeChoice, fetchPublicTheme } from "@/features/operations/theme-mapping";
import { AA_NORMAL, contrastRatio } from "@/lib/theme/contrast";
import {
  THEME_PRESETS, resolveTokens, type CustomColours, type ThemeChoice,
} from "@/lib/theme/presets";
import { cn } from "@/lib/utils";

/**
 * Colour grading: 6 presets (Ember & Oak charcoal/gold/cream default),
 * light/dark/system within each preset, custom primary/accent/background
 * with live AA contrast check.
 *
 * Preset/custom colours are site-wide on the backend (GET
 * /public/theme on load, POST /admin/theme/preset/:key or PUT
 * /admin/theme on save — see operations/theme-mapping). The
 * light/dark/system mode has no backend counterpart and stays
 * per-device in localStorage. Demo mode: local choice only, labelled.
 */
export function ThemeGrading() {
  const { choice, resolved, setChoice } = useTheme();
  const { toast } = useToast();
  const [custom, setCustom] = useState<CustomColours>(
    choice.custom ?? { primary: "#C9A24B", accent: "#7A5A1E", background: "#F5EEDD" },
  );
  const { tokens } = resolveTokens(choice, resolved === "dark");

  const pairs: { label: string; fg: string; bg: string }[] = [
    { label: "Body text on background", fg: tokens["--color-ink"], bg: tokens["--color-background"] },
    { label: "Accent text on background", fg: tokens["--color-gold-text"], bg: tokens["--color-background"] },
    { label: "Button text on primary", fg: tokens["--color-on-primary"], bg: tokens["--color-primary"] },
    { label: "Header text on secondary", fg: tokens["--color-on-dark"], bg: tokens["--color-secondary"] },
  ];

  // Load the site-wide theme once when a backend is configured;
  // per-device mode is preserved.
  useEffect(() => {
    if (!isBackendConfigured()) return;
    let cancelled = false;
    fetchPublicTheme(choice.mode)
      .then(({ choice: live }) => {
        if (!cancelled && live) {
          setChoice(live);
          if (live.custom) setCustom(live.custom);
        }
      })
      .catch((e) => { if (!cancelled) toast(errMessage(e), "error"); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function persist(next: ThemeChoice, message: string): Promise<void> {
    const previous = choice;
    setChoice(next);
    try {
      const { isSample } = await applyThemeChoice(next);
      toast(isSample
        ? `${message} Saved on this device (demo — backend not connected).`
        : `${message} Saved site-wide. Light/dark mode stays on this device.`);
    } catch (e) {
      setChoice(previous);
      toast(errMessage(e), "error");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-muted">
          Charcoal / gold / cream is the Ember &amp; Oak default and stays the design base.
          Pick another colour combination, or grade your own — the whole site (guest + dashboard)
          follows instantly, in light, dark or system mode.
        </p>
        <ThemeToggle />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Colour preset">
        {THEME_PRESETS.map((preset) => {
          const t = preset[resolved];
          const selected = choice.presetId === preset.id && !choice.custom;
          return (
            <button key={preset.id} role="radio" aria-checked={selected}
              onClick={() => persist({ ...choice, presetId: preset.id, custom: null }, `${preset.name} applied.`)}
              className={cn("min-h-11 rounded-lg border p-4 text-left transition-colors",
                selected ? "border-gold-text bg-surface" : "border-line bg-surface/40 hover:border-gold-text")}>
              <span className="flex gap-1.5" aria-hidden>
                {[t["--color-secondary"], t["--color-primary"], t["--color-background"], t["--color-gold-text"]].map((c) => (
                  <span key={c} className="size-8 rounded-full border border-line" style={{ background: c }} />
                ))}
              </span>
              <span className="mt-2 flex items-center gap-2 font-semibold">
                {preset.name}
                {selected && <Badge tone="gold"><Check className="size-3.5" aria-hidden /> Active</Badge>}
              </span>
              <span className="mt-0.5 block text-sm text-ink-muted">{preset.description}</span>
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-lg border border-line" aria-label="Live theme preview">
        <div className="p-5" style={{ background: tokens["--color-secondary"], color: tokens["--color-on-dark"] }}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em]" style={{ color: tokens["--color-primary"] }}>Ember &amp; Oak</p>
          <p className="mt-1 font-display text-2xl font-semibold">Wood-fired cooking, poured with patience.</p>
          <span className="mt-3 inline-flex min-h-11 items-center rounded-full px-5 font-semibold"
            style={{ background: tokens["--color-primary"], color: tokens["--color-on-primary"] }}>Book a table</span>
        </div>
        <div className="p-5" style={{ background: tokens["--color-background"], color: tokens["--color-ink"] }}>
          <p className="font-display text-xl font-semibold">Signature dishes</p>
          <p className="text-sm" style={{ color: tokens["--color-ink-muted"] }}>Body text and muted text on the page background.</p>
          <p className="mt-1 font-semibold" style={{ color: tokens["--color-gold-text"] }}>Ember Steak · $46</p>
        </div>
      </div>

      <div>
        <h3 className="font-display text-xl font-semibold">Contrast check (WCAG AA ≥ {AA_NORMAL}:1)</h3>
        <ul className="mt-3 space-y-2">
          {pairs.map((pair) => {
            const ratio = contrastRatio(pair.fg, pair.bg);
            const pass = ratio >= AA_NORMAL;
            return (
              <li key={pair.label} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface/40 px-4 py-2.5 text-sm">
                <span>{pair.label} <span className="text-ink-muted">({pair.fg} on {pair.bg})</span></span>
                <Badge tone={pass ? "success" : "error"}>
                  {pass ? <Check className="size-3.5" aria-hidden /> : <TriangleAlert className="size-3.5" aria-hidden />}
                  {ratio.toFixed(2)}:1 {pass ? "AA pass" : "below AA — adjust colours"}
                </Badge>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h3 className="font-display text-xl font-semibold">Custom grading</h3>
        <p className="mt-1 text-sm text-ink-muted">Override primary, accent text and background on top of the selected preset.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {(["primary", "accent", "background"] as const).map((key) => (
            <Field key={key} id={`custom-${key}`} label={key === "primary" ? "Primary" : key === "accent" ? "Accent text" : "Background"}>
              <div className="flex items-center gap-2">
                <input id={`custom-${key}`} type="color" value={custom[key]} aria-label={`${key} colour picker`}
                  onChange={(e) => setCustom({ ...custom, [key]: e.target.value })}
                  className="h-12 w-14 shrink-0 cursor-pointer rounded-input border border-line bg-surface p-1" />
                <TextInput aria-label={`${key} hex value`} autoComplete="off" autoCapitalize="none" spellCheck={false} value={custom[key]}
                  onChange={(e) => setCustom({ ...custom, [key]: e.target.value })} />
              </div>
            </Field>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => persist({ ...choice, custom }, "Custom grading applied.")}>Apply custom colours</Button>
          <Button variant="secondary" onClick={() => { setCustom({ primary: "#C9A24B", accent: "#7A5A1E", background: "#F5EEDD" }); void persist({ presetId: "ember-oak", mode: "light", custom: null }, "Reset to Ember & Oak default (charcoal / gold / cream, light)."); }}>
            <RotateCcw className="size-4" aria-hidden /> Reset to default
          </Button>
        </div>
        {choice.custom && <p className="mt-2 text-sm text-ink-muted">Custom grading is active on top of the preset. Check the contrast list above before keeping it.</p>}
      </div>
    </div>
  );
}
