import { describe, expect, it } from "vitest";
import { parseInline } from "@/lib/inline";

describe("edição direto no campo", () => {
  it("converte valores com segurança", () => {
    expect(parseInline("transactions", "amount_cents", "1.234,56")).toBe(123456);
    expect(parseInline("account_balance", "real_balance", "-50,00")).toBe(-5000);
    expect(parseInline("cards", "personal_limit_cents", "")).toBeNull();
    expect(parseInline("cards", "closing_day", "31")).toBe(31);
    expect(parseInline("settings", "contribution_bps", "20")).toBe(2000);
    expect(parseInline("savings_config", "cdi_percent", "110,5")).toBe(110.5);
    expect(parseInline("transactions", "description", "  ")).toBeNull();
  });
  it("recusa campos fora da lista e valores inválidos", () => {
    expect(() => parseInline("transactions", "user_id", "x")).toThrow(/não pode ser editado/);
    expect(() => parseInline("transactions", "kind", "income")).toThrow(/não pode ser editado/);
    expect(() => parseInline("audit_events", "action", "x")).toThrow();
    expect(() => parseInline("transactions", "amount_cents", "0")).toThrow(/maior que zero/);
    expect(() => parseInline("transactions", "amount_cents", "-5")).toThrow(/negativo/);
    expect(() => parseInline("cards", "due_day", "32")).toThrow();
    expect(() => parseInline("transactions", "occurred_on", "2026-02-30")).toThrow(/Data/);
    expect(() => parseInline("transactions", "classification", "luxo")).toThrow();
  });
});
