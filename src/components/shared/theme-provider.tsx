"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { parseThemeChoice } from "@/lib/theme/choice";
import {
  DEFAULT_THEME, THEME_STORAGE_KEY, resolveTokens,
  type ThemeChoice, type ThemeMode,
} from "@/lib/theme/presets";

export interface ThemeState {
  choice: ThemeChoice;
  resolved: "light" | "dark";
  setChoice: (next: ThemeChoice) => void;
  setMode: (mode: ThemeMode) => void;
  reset: () => void;
}
const ThemeCtx = createContext<ThemeState>({
  choice: DEFAULT_THEME, resolved: "light",
  setChoice: () => {}, setMode: () => {}, reset: () => {},
});
export const useTheme = (): ThemeState => useContext(ThemeCtx);

function apply(choice: ThemeChoice) {
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const { tokens, resolved } = resolveTokens(choice, systemDark);
  const root = document.documentElement;
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty(k, v);
  root.dataset.theme = resolved;
  root.dataset.preset = choice.presetId;
  return resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(DEFAULT_THEME);
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  // Latest choice for event listeners (system-scheme + cross-tab),
  // so switching to "system" after mount still follows the OS and a
  // mode change in another tab is adopted instead of overwritten.
  const choiceRef = useRef<ThemeChoice>(DEFAULT_THEME);
  const adopt = useCallback((next: ThemeChoice) => {
    choiceRef.current = next;
    setChoiceState(next);
    setResolved(apply(next));
  }, []);

  useEffect(() => {
    let initial = DEFAULT_THEME;
    try {
      initial = parseThemeChoice(localStorage.getItem(THEME_STORAGE_KEY));
    } catch { /* keep default */ }
    // Hydration-safe: saved theme is read after mount (no-flash script already painted it).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    adopt(initial);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSchemeChange = () => {
      if (choiceRef.current.mode === "system") {
        setResolved(apply(choiceRef.current));
      }
    };
    mq.addEventListener("change", onSchemeChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY) return;
      adopt(parseThemeChoice(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onSchemeChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [adopt]);

  const setChoice = useCallback((next: ThemeChoice) => {
    adopt(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* private mode: mode still applies for this session */ }
  }, [adopt]);
  const setMode = useCallback((mode: ThemeMode) => {
    // Per-device persistence: backend theme is site-wide colours
    // only and account preferences carry no theme field, so the
    // mode lives in localStorage (validated on read, synced across
    // tabs via the storage listener above).
    const next = { ...choiceRef.current, mode };
    adopt(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* private mode: mode still applies for this session */ }
  }, [adopt]);
  const reset = useCallback(() => setChoice(DEFAULT_THEME), [setChoice]);

  return <ThemeCtx.Provider value={{ choice, resolved, setChoice, setMode, reset }}>{children}</ThemeCtx.Provider>;
}
