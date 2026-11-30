/** CSV para Excel/Planilhas em pt-BR: separador ";", BOM UTF-8 e proteção contra injeção de fórmula. */
const NUMERIC = /^-?\d+(,\d{1,2})?$/;

export function toCSV(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (value: string | number | null | undefined) => {
    if (value === null || value === undefined) return "";
    let s = String(value);
    if (typeof value === "string" && !NUMERIC.test(s) && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    if (/[";\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [header, ...rows].map((r) => r.map(cell).join(";"));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** Centavos como decimal pt-BR para planilha: -123456 -> "-1234,56". */
export function centsForCSV(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}
