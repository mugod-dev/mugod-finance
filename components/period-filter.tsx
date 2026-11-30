import type { ReactNode } from "react";
import { buttonClass } from "./ui";

/** Filtro de período via GET (funciona sem JavaScript). */
export function PeriodFilter({ period, from, to, extra }: { period: string; from: string; to: string; extra?: ReactNode }) {
  return (
    <form method="get" className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <select name="p" defaultValue={period} aria-label="Período" className="min-h-11 rounded-xl border border-line bg-bg px-3">
          <option value="day">Hoje</option>
          <option value="week">Esta semana</option>
          <option value="month">Este mês</option>
          <option value="year">Este ano</option>
          <option value="custom">Personalizado</option>
        </select>
        <input type="date" name="from" defaultValue={from} aria-label="De" className="min-h-11 rounded-xl border border-line bg-bg px-3" />
        <input type="date" name="to" defaultValue={to} aria-label="Até" className="min-h-11 rounded-xl border border-line bg-bg px-3" />
      </div>
      {extra && <div className="flex flex-wrap gap-2">{extra}</div>}
      <div>
        <button type="submit" className={buttonClass("secondary")}>Aplicar filtros</button>
      </div>
      <p className="text-xs text-muted">Datas personalizadas valem quando o período é “Personalizado”.</p>
    </form>
  );
}
