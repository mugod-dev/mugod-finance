import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { formatMoney } from "@/lib/finance/money";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

const buttonStyles = {
  primary: "bg-pos text-on-accent hover:brightness-110 font-semibold",
  secondary: "bg-surface-2 text-fg border border-line hover:border-muted",
  ghost: "text-fg hover:bg-surface-2",
  danger: "bg-neg text-on-accent hover:brightness-110 font-semibold",
} as const;

export type ButtonVariant = keyof typeof buttonStyles;

export function buttonClass(variant: ButtonVariant = "secondary", extra?: string) {
  return cn(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm transition disabled:cursor-not-allowed disabled:opacity-50",
    buttonStyles[variant],
    extra,
  );
}

export function Button({ variant = "secondary", className, ...props }: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

export function LinkButton({ variant = "secondary", className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={buttonClass(variant, className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("min-w-0 rounded-2xl border border-line bg-surface p-4", className)} {...props} />;
}

export function CardTitle({ children, action, as: Tag = "h2" }: { children: ReactNode; action?: ReactNode; as?: "h2" | "h3" }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <Tag className="text-sm font-semibold text-muted">{children}</Tag>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="no-print flex flex-wrap gap-2">{action}</div>}
    </header>
  );
}

/** Valor em reais com números tabulares. Tom opcional sempre acompanhado de sinal/texto (não só cor). */
export function Money({ cents, tone, sign, className }: { cents: number; tone?: "auto" | "pos" | "neg" | "muted"; sign?: boolean; className?: string }) {
  const t = tone === "auto" ? (cents < 0 ? "neg" : cents > 0 ? "pos" : "muted") : tone;
  return (
    <span className={cn("tabular whitespace-nowrap", t === "pos" && "text-pos", t === "neg" && "text-neg", t === "muted" && "text-muted", className)}>
      {formatMoney(cents, { sign })}
    </span>
  );
}

export function Stat({ label, cents, hint, tone, big }: { label: string; cents: number; hint?: ReactNode; tone?: "auto" | "pos" | "neg"; big?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 font-semibold", big ? "text-3xl" : "text-lg")}>
        <Money cents={cents} tone={tone} />
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "pos" | "neg" | "warn" | "info" | "muted"; children: ReactNode }) {
  const tones = {
    pos: "border-pos/40 text-pos",
    neg: "border-neg/40 text-neg",
    warn: "border-warn/40 text-warn",
    info: "border-info/40 text-info",
    muted: "border-line text-muted",
  };
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

/** Barra visual limitada a 100%; o texto mostra o valor real (pode passar de 100%). */
export function Progress({ value, label, tone = "pos" }: { value: number; label: string; tone?: "pos" | "warn" | "neg" }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  const color = { pos: "bg-pos", warn: "bg-warn", neg: "bg-neg" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={`${Math.round(value * 100)}%`} className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div className={cn("h-full rounded-full", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line p-6 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p className="text-xs text-neg" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClass =
  "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg placeholder:text-muted/70 focus:border-info focus:outline-none disabled:opacity-60";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={cn(inputClass, "appearance-auto", props.className)} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={cn(inputClass, "min-h-20 py-2", props.className)} />;
}

export function Table({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[520px] text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export const th = "border-b border-line py-2 pr-3 text-left text-xs font-medium text-muted";
export const td = "border-b border-line/60 py-2.5 pr-3 align-top";
