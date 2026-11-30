import { formatMoney } from "@/lib/finance/money";

/** Lista com barras proporcionais: legível por leitor de tela e sem depender de cor. */
export function BarList({ items, total }: { items: { label: string; cents: number; color?: string; extra?: string }[]; total?: number }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.cents)));
  const sum = total ?? items.reduce((a, b) => a + b.cents, 0);
  return (
    <ul className="flex flex-col gap-3">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 truncate">
              {i.color && <span className="size-2.5 shrink-0 rounded-full" style={{ background: i.color }} aria-hidden />}
              {i.label}
            </span>
            <span className="tabular shrink-0">
              {formatMoney(i.cents)}
              {sum > 0 && <span className="ml-2 text-xs text-muted">{Math.round((i.cents / sum) * 100)}%</span>}
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${(Math.abs(i.cents) / max) * 100}%`, background: i.color ?? "var(--info)" }} />
          </div>
          {i.extra && <p className="mt-1 text-xs text-muted">{i.extra}</p>}
        </li>
      ))}
    </ul>
  );
}
