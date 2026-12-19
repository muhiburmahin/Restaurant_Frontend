"use client";
import { CircleAlert } from "lucide-react";
import {
  createContext, useContext,
  type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

const inputCls = (error?: string) => cn(
  "min-h-12 w-full rounded-input border bg-surface px-4 py-3 text-base text-ink placeholder:text-ink-muted",
  "transition-colors hover:border-gold-text focus:border-gold-text focus:outline-none",
  error ? "border-error" : "border-line",
);

/** Field wires its hint/error text + required state into the nested control
 *  so screen readers announce them (aria-describedby / aria-required). */
export interface FieldContextValue { describedBy?: string; required?: boolean }
const FieldCtx = createContext<FieldContextValue>({});

export function Field({ id, label, required, optional, error, hint, children }:
  { id: string; label: string; required?: boolean; optional?: boolean; error?: string; hint?: string; children: ReactNode }) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}{required && <span aria-hidden className="field-required text-error"> *</span>}
        {optional && <span className="field-optional font-normal text-ink-muted"> (Optional)</span>}
      </label>
      <FieldCtx.Provider value={{ describedBy, required }}>{children}</FieldCtx.Provider>
      {hint && !error && <p id={`${id}-hint`} className="field-hint text-sm text-ink-muted">{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="field-error flex items-start gap-1.5 text-sm font-medium text-error">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{error}
        </p>
      )}
    </div>
  );
}

export interface FieldControlProps { error?: string }
type Base = FieldControlProps;
function useFieldAria(error: string | undefined, id: string | undefined,
  describedByProp: string | undefined, requiredProp: boolean | undefined) {
  const ctx = useContext(FieldCtx);
  return {
    "aria-invalid": !!error,
    "aria-describedby": describedByProp ?? ctx.describedBy ?? (error && id ? `${id}-error` : undefined),
    "aria-required": requiredProp ?? ctx.required ?? undefined,
  };
}

/** Mobile-keyboard / autofill defaults (WCAG 1.3.5 sweep, QA batch 39):
 *  inputMode follows the input type so email/tel/url/search/number fields
 *  open the right keyboard without every form repeating it; search fields
 *  get the search return key; machine-read values (email, url, password,
 *  card, one-time code, postal code) are never auto-capitalised or
 *  spell-checked. Explicit props always win. `name` defaults to the id —
 *  password managers and autofill key off name + autoComplete together,
 *  and every form here submits via onSubmit, so this changes no payload. */
const NO_CAPITALISE = new Set([
  "email", "username", "current-password", "new-password", "one-time-code",
  "cc-number", "cc-exp", "cc-csc", "postal-code",
]);
function inputDefaults(props: InputHTMLAttributes<HTMLInputElement>) {
  const type = props.type ?? "text";
  const step = String(props.step ?? "");
  const inputMode = props.inputMode ?? (
    type === "email" ? "email"
    : type === "tel" ? "tel"
    : type === "url" ? "url"
    : type === "search" ? "search"
    : type === "number" ? (step.includes(".") || step === "any" ? "decimal" : "numeric")
    : undefined
  );
  const machineRead = type === "email" || type === "url" || type === "password"
    || NO_CAPITALISE.has(props.autoComplete ?? "");
  return {
    inputMode,
    enterKeyHint: props.enterKeyHint ?? (type === "search" ? "search" as const : undefined),
    autoCapitalize: props.autoCapitalize ?? (machineRead ? "none" : undefined),
    spellCheck: props.spellCheck ?? (machineRead ? false : undefined),
  };
}

export function TextInput({ error, className, id, ...props }: InputHTMLAttributes<HTMLInputElement> & Base) {
  const aria = useFieldAria(error, id, props["aria-describedby"], props.required);
  return <input id={id} name={props.name ?? id} {...inputDefaults(props)} {...aria} className={cn(inputCls(error), className)} {...props} />;
}
export function SelectInput({ error, className, id, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & Base) {
  const aria = useFieldAria(error, id, props["aria-describedby"], props.required);
  return <select id={id} name={props.name ?? id} {...aria} className={cn(inputCls(error), className)} {...props}>{children}</select>;
}
export function TextArea({ error, className, id, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & Base) {
  const aria = useFieldAria(error, id, props["aria-describedby"], props.required);
  return <textarea id={id} name={props.name ?? id} {...aria} className={cn(inputCls(error), "min-h-28", className)} {...props} />;
}
