"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Field, TextInput } from "@/components/ui/field";

/** Password input with show/hide, matching the reset-password page. */
export interface PasswordFieldProps {
  id: string; label: string; value: string; error?: string;
  autoComplete: "current-password" | "new-password";
  placeholder: string; hint?: string;
  onChange: (value: string) => void;
}

export function PasswordField({
  id, label, value, error, autoComplete, placeholder, hint, onChange,
}: PasswordFieldProps) {
  const [show, setShow] = useState(false);
  return (
    <Field id={id} label={label} required error={error} hint={hint}>
      <div className="relative">
        <TextInput id={id} type={show ? "text" : "password"} autoComplete={autoComplete}
          placeholder={placeholder} className="pr-24" value={value} error={error}
          onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show}
          aria-label={`${show ? "Hide" : "Show"} ${label.toLowerCase()}`}
          className="absolute right-1 top-1/2 flex min-h-11 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-gold-text hover:bg-surface">
          {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </Field>
  );
}
