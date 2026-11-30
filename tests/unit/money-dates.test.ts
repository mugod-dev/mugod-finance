import { describe, expect, it } from "vitest";
import { formatMoney, parseMoney, percentOf, centsToInput } from "@/lib/finance/money";
import { addMonths, daysRemainingInclusive, periodRange, todayISO, weekStart } from "@/lib/finance/dates";

describe("dinheiro em centavos", () => {
  it("lê formatos pt-BR sem float", () => {
    expect(parseMoney("1.234,56")).toBe(123456);
    expect(parseMoney("R$ 10")).toBe(1000);
    expect(parseMoney("0,1")).toBe(10);
    expect(parseMoney("1234.5")).toBe(123450);
    expect(parseMoney("1.000")).toBe(100000);
    expect(parseMoney("0,07")).toBe(7);
    expect(parseMoney("-25,00")).toBe(-2500);
  });
  it("rejeita entradas inválidas", () => {
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("1,234,5")).toBeNull();
    expect(parseMoney("1,234")).toBeNull();
  });
  it("formata BRL", () => {
    expect(formatMoney(123456)).toBe("R$ 1.234,56");
    expect(formatMoney(-5)).toBe("-R$ 0,05");
    expect(formatMoney(100000, { sign: true })).toBe("+R$ 1.000,00");
    expect(centsToInput(123456)).toBe("1234,56");
  });
  it("percentual em pontos-base arredonda para baixo", () => {
    expect(percentOf(25000, 2000)).toBe(5000);
    expect(percentOf(333, 2000)).toBe(66);
  });
});

describe("datas civis", () => {
  it("soma meses respeitando fim de mês e fevereiro", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
  });
  it("usa o fuso de São Paulo para 'hoje'", () => {
    // 02:30 UTC de 1º/12 ainda é 30/11 em São Paulo (UTC-3)
    expect(todayISO(new Date("2026-12-01T02:30:00Z"))).toBe("2026-11-30");
  });
  it("dias restantes são inclusivos", () => {
    expect(daysRemainingInclusive("2026-11-30", "2026-11-30")).toBe(1);
    expect(daysRemainingInclusive("2026-11-01", "2026-11-30")).toBe(30);
  });
  it("semana começa na segunda", () => {
    expect(weekStart("2026-11-29")).toBe("2026-11-23"); // domingo
    expect(periodRange("week", "2026-11-25")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
  });
});
