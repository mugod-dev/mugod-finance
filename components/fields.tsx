"use client";

import type { ComponentProps, ReactNode } from "react";
import { useFieldError } from "./action-form";
import { Field, Input, Select, Textarea, cn } from "./ui";

type Base = { name: string; label: string; hint?: ReactNode; id?: string };

export function TextField({ name, label, hint, id, ...props }: Base & ComponentProps<"input">) {
  const error = useFieldError(name);
  const fid = id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={fid} hint={hint} error={error}>
      <Input id={fid} name={name} aria-invalid={!!error} aria-describedby={error ? `${fid}-err` : undefined} {...props} />
    </Field>
  );
}

/** Campo de valor em reais: teclado numérico no celular, aceita "1.234,56". */
export function MoneyField({ name, label, hint, id, defaultValue, autoFocus, required }: Base & { defaultValue?: string; autoFocus?: boolean; required?: boolean }) {
  const error = useFieldError(name);
  const fid = id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={fid} hint={hint} error={error}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted" aria-hidden>
          R$
        </span>
        <Input
          id={fid}
          name={name}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          required={required}
          aria-invalid={!!error}
          className="tabular pl-10 text-lg"
        />
      </div>
    </Field>
  );
}

export function SelectField({ name, label, hint, id, children, ...props }: Base & ComponentProps<"select">) {
  const error = useFieldError(name);
  const fid = id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={fid} hint={hint} error={error}>
      <Select id={fid} name={name} aria-invalid={!!error} {...props}>
        {children}
      </Select>
    </Field>
  );
}

export function TextAreaField({ name, label, hint, id, ...props }: Base & ComponentProps<"textarea">) {
  const error = useFieldError(name);
  const fid = id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={fid} hint={hint} error={error}>
      <Textarea id={fid} name={name} aria-invalid={!!error} {...props} />
    </Field>
  );
}

export function CheckField({ name, label, hint, defaultChecked, className, value }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean; className?: string; value?: string }) {
  const error = useFieldError(name);
  return (
    <div className={className}>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-5 shrink-0 accent-[var(--pos)]" />
        <span>{label}</span>
      </label>
      {hint && <p className="ml-8 text-xs text-muted">{hint}</p>}
      {error && <p className="ml-8 text-xs text-neg">{error}</p>}
    </div>
  );
}

export function Segmented<T extends string>({
  name,
  value,
  onChange,
  options,
  label,
}: {
  name?: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("min-h-10 rounded-lg px-2 text-sm", value === o.value ? "bg-surface font-semibold text-fg shadow" : "text-muted")}
        >
          {o.label}
        </button>
      ))}
      {name && <input type="hidden" name={name} value={value} />}
    </div>
  );
}
