import { addDays, addMonths, type ISODate } from "./dates";

export type Frequency = "weekly" | "monthly" | "yearly";

/**
 * Datas de uma regra recorrente entre `from` e `until`, sempre calculadas a partir da data inicial
 * (âncora) para não "escorregar" no fim do mês: 31/01, 28/02, 31/03...
 * Cada data vira uma ocorrência com chave única (regra + data), então gerar de novo não duplica.
 */
export function occurrenceDates(
  rule: { frequency: Frequency; start_on: ISODate; end_on?: ISODate | null },
  from: ISODate,
  until: ISODate,
): ISODate[] {
  const out: ISODate[] = [];
  const last = rule.end_on && rule.end_on < until ? rule.end_on : until;
  for (let n = 0; n < 2000; n++) {
    const date =
      rule.frequency === "weekly"
        ? addDays(rule.start_on, 7 * n)
        : addMonths(rule.start_on, rule.frequency === "monthly" ? n : 12 * n);
    if (date > last) break;
    if (date >= from) out.push(date);
  }
  return out;
}
