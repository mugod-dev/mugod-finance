import Link from "next/link";
import { AlertTriangle, Info, OctagonAlert } from "lucide-react";
import type { Alert } from "@/lib/finance/overview";
import { DismissAlert } from "./dismiss-alert";
import { cn } from "./ui";

export function AlertList({ alerts, className }: { alerts: Alert[]; className?: string }) {
  if (!alerts.length) return null;
  const Icon = { danger: OctagonAlert, warning: AlertTriangle, info: Info };
  const prefix = { danger: "Urgente", warning: "Atenção", info: "Aviso" };
  return (
    <ul className={className ?? "flex flex-col gap-2"} aria-label="Alertas">
      {alerts.map((a) => {
        const I = Icon[a.tone];
        return (
          <li key={a.key} className={cn("flex items-start gap-3 rounded-xl border bg-surface px-3 py-2", a.tone === "danger" ? "border-neg/50" : a.tone === "warning" ? "border-warn/50" : "border-line")}>
            <I className={cn("mt-0.5 size-5 shrink-0", a.tone === "danger" ? "text-neg" : a.tone === "warning" ? "text-warn" : "text-info")} aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">
                <span className="sr-only">{prefix[a.tone]}: </span>
                {a.href ? <Link href={a.href} className="hover:underline">{a.title}</Link> : a.title}
              </p>
              <p className="text-muted">{a.detail}</p>
            </div>
            <DismissAlert alertKey={a.key} />
          </li>
        );
      })}
    </ul>
  );
}
