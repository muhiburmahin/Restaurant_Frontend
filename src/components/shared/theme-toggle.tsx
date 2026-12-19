"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "./theme-provider";
import type { ThemeMode } from "@/lib/theme/presets";

const OPTIONS: { mode: ThemeMode; label: string; icon: typeof Sun }[] = [
  { mode: "light", label: "Light theme", icon: Sun },
  { mode: "dark", label: "Dark theme", icon: Moon },
  { mode: "system", label: "System theme", icon: Monitor },
];

export function ThemeToggle({ dark = false }: { dark?: boolean }) {
  const { choice, setMode } = useTheme();
  return (
    <div role="group" aria-label="Colour mode" className={`flex items-center gap-0.5 rounded-full border p-0.5 ${dark ? "border-line-dark" : "border-line"}`}>
      {OPTIONS.map(({ mode, label, icon: Icon }) => (
        <button key={mode} aria-label={label} aria-pressed={choice.mode === mode} title={label}
          onClick={() => setMode(mode)}
          className={`flex min-h-9 min-w-9 items-center justify-center rounded-full ${choice.mode === mode ? "bg-primary text-on-primary" : dark ? "text-on-dark/75 hover:text-primary-on-dark" : "text-ink-muted hover:text-gold-text"}`}>
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}
