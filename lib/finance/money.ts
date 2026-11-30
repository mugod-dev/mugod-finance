/** Dinheiro sempre em centavos inteiros. Nunca usar float para cálculo. */
export type Cents = number;

export function assertCents(value: unknown, label = "valor"): Cents {
  if (typeof value === "string" && /^-?\d+$/.test(value)) value = Number(value);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error(`${label} inválido: esperado inteiro em centavos`);
  }
  return value;
}

/** Converte valores vindos do banco (bigint pode chegar como number ou string). */
export function toCents(value: unknown): Cents {
  if (value === null || value === undefined) return 0;
  return assertCents(value);
}

/**
 * Lê valores digitados em pt-BR: "1.234,56", "1234,56", "R$ 10", "10", "0,5", "1234.56".
 * Retorna null quando não é um valor válido. Não usa float.
 */
export function parseMoney(input: string | null | undefined): Cents | null {
  if (input === null || input === undefined) return null;
  let s = String(input).replace(/\s| /g, "").replace(/^R\$/i, "");
  let negative = false;
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }
  if (s === "") return null;
  let intPart: string;
  let decPart = "";
  if (s.includes(",")) {
    if ((s.match(/,/g) ?? []).length > 1) return null;
    const [i, d] = s.split(",");
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(i || "0")) return null;
    intPart = (i || "0").replace(/\./g, "");
    decPart = d ?? "";
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    intPart = s.replace(/\./g, "");
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    [intPart, decPart] = s.split(".");
  } else if (/^\d+$/.test(s)) {
    intPart = s;
  } else {
    return null;
  }
  if (!/^\d*$/.test(decPart) || decPart.length > 2) return null;
  const cents = Number(intPart) * 100 + Number((decPart + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

const groupFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** "R$ 1.234,56" / "-R$ 10,00". Formata sem passar por float. */
export function formatMoney(cents: Cents, options: { sign?: boolean; symbol?: boolean } = {}): string {
  const value = assertCents(cents);
  const abs = Math.abs(value);
  const reais = Math.trunc(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  const body = `${options.symbol === false ? "" : "R$ "}${groupFormatter.format(reais)},${centavos}`;
  if (value < 0) return `-${body}`;
  if (options.sign && value > 0) return `+${body}`;
  return body;
}

/** Valor para campo de formulário: "1234,56". */
export function centsToInput(cents: Cents): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** Percentual em pontos-base (2000 = 20%), arredondado para baixo, sem float. */
export function percentOf(cents: Cents, bps: number): Cents {
  return Number((BigInt(assertCents(cents)) * BigInt(Math.trunc(bps))) / 10000n);
}

export function sum(values: Iterable<Cents>): Cents {
  let total = 0;
  for (const v of values) total += v;
  if (!Number.isSafeInteger(total)) throw new Error("Soma fora do limite seguro");
  return total;
}

/** Proporção para exibição (0..n), sem limitar a 1. */
export function ratio(part: Cents, whole: Cents): number {
  if (whole <= 0) return part > 0 ? 1 : 0;
  return part / whole;
}
