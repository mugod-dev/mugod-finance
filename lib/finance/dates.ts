/** Datas civis como "YYYY-MM-DD" no fuso America/Sao_Paulo. Aritmética em UTC para não sofrer com horário de verão. */
export type ISODate = string;
export const APP_TIMEZONE = "America/Sao_Paulo";

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !ISO_RE.test(value)) return false;
  const { y, m, d } = parts(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parts(iso: ISODate) {
  const match = ISO_RE.exec(iso);
  if (!match) throw new Error(`Data inválida: ${iso}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function toISO(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function todayISO(now: Date = new Date(), timeZone = APP_TIMEZONE): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Soma meses mantendo o dia, limitado ao último dia do mês (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(iso: ISODate, n: number): ISODate {
  const { y, m, d } = parts(iso);
  const index = y * 12 + (m - 1) + n;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return toISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function addDays(iso: ISODate, n: number): ISODate {
  const { y, m, d } = parts(iso);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return toISO(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function diffDays(a: ISODate, b: ISODate): number {
  const pa = parts(a);
  const pb = parts(b);
  return Math.round((Date.UTC(pa.y, pa.m - 1, pa.d) - Date.UTC(pb.y, pb.m - 1, pb.d)) / 86_400_000);
}

export function monthStart(iso: ISODate): ISODate {
  const { y, m } = parts(iso);
  return toISO(y, m, 1);
}

export function monthEnd(iso: ISODate): ISODate {
  const { y, m } = parts(iso);
  return toISO(y, m, daysInMonth(y, m));
}

/** Dias restantes contando hoje e o último dia. */
export function daysRemainingInclusive(today: ISODate, end: ISODate): number {
  return Math.max(1, diffDays(end, today) + 1);
}

/** Segunda-feira da semana ISO. */
export function weekStart(iso: ISODate): ISODate {
  const { y, m, d } = parts(iso);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

export function inRange(iso: ISODate, from: ISODate, to: ISODate): boolean {
  return iso >= from && iso <= to;
}

export function formatDate(iso: ISODate): string {
  const { y, m, d } = parts(iso);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function formatMonth(iso: ISODate, long = false): string {
  const { y, m } = parts(iso);
  return long ? `${MONTHS_LONG[m - 1]} de ${y}` : `${MONTHS[m - 1]}/${y}`;
}

/** "Novembro de 2026" (só a primeira letra maiúscula). */
export function formatMonthTitle(iso: ISODate): string {
  const s = formatMonth(iso, true);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export type PeriodKey = "day" | "week" | "month" | "year" | "custom";

export function periodRange(key: PeriodKey, today: ISODate, custom?: { from?: string; to?: string }): { from: ISODate; to: ISODate } {
  switch (key) {
    case "day":
      return { from: today, to: today };
    case "week": {
      const from = weekStart(today);
      return { from, to: addDays(from, 6) };
    }
    case "year": {
      const { y } = parts(today);
      return { from: toISO(y, 1, 1), to: toISO(y, 12, 31) };
    }
    case "custom": {
      const from = isISODate(custom?.from) ? custom.from : monthStart(today);
      const to = isISODate(custom?.to) ? custom.to : monthEnd(today);
      return from <= to ? { from, to } : { from: to, to: from };
    }
    default:
      return { from: monthStart(today), to: monthEnd(today) };
  }
}
