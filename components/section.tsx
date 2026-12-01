import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./ui";

export function Section({ title, icon: Icon, action, children, className, id }: { title: string; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} aria-label={title} className={cn("min-w-0 rounded-2xl border border-line bg-surface", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {Icon && <Icon className="size-4 text-muted" aria-hidden />}
          {title}
        </h2>
        {action && <div className="flex flex-wrap items-center gap-1 text-sm">{action}</div>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, hint, highlight, tone }: { label: string; value: ReactNode; hint?: ReactNode; highlight?: boolean; tone?: "pos" | "neg" }) {
  return (
    <div className={cn("min-w-0 rounded-2xl border p-4", highlight ? "border-pos/40 bg-gradient-to-br from-pos/15 to-surface" : "border-line bg-surface")}>
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className={cn("tabular mt-1.5 truncate font-semibold tracking-tight", highlight ? "text-3xl" : "text-xl", tone === "neg" && "text-neg", tone === "pos" && "text-pos")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
