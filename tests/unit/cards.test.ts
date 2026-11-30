import { describe, expect, it } from "vitest";
import {
  buildInstallmentPlan,
  cardPosition,
  invoiceDates,
  invoiceStatus,
  purchaseCompetence,
  splitInstallments,
} from "@/lib/finance/cards";
import type { InvoiceTotals } from "@/lib/finance/types";

const inv = (over: Partial<InvoiceTotals>): InvoiceTotals => ({
  invoice_id: "i",
  card_id: "c",
  competence: "2026-11-01",
  closing_date: "2026-11-05",
  due_date: "2026-11-12",
  charges_cents: 0,
  fees_cents: 0,
  credits_cents: 0,
  paid_cents: 0,
  ...over,
});

describe("parcelas", () => {
  it("300 em 3x = três parcelas de 100", () => {
    expect(splitInstallments(30000, 3)).toEqual([10000, 10000, 10000]);
  });
  it("distribui centavos residuais e soma exatamente o preço", () => {
    const parts = splitInstallments(10000, 3);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10000);
    for (const n of [1, 2, 5, 7, 12, 48]) {
      expect(splitInstallments(123457, n).reduce((a, b) => a + b, 0)).toBe(123457);
    }
  });
});

describe("competência da fatura", () => {
  it("antes do fechamento entra na fatura do mês; no dia do fechamento vai para a próxima", () => {
    expect(purchaseCompetence("2026-11-04", 5)).toBe("2026-11-01");
    expect(purchaseCompetence("2026-11-05", 5)).toBe("2026-12-01");
  });
  it("fechamento no fim do mês e em fevereiro", () => {
    expect(purchaseCompetence("2026-02-27", 31)).toBe("2026-02-01");
    expect(purchaseCompetence("2026-02-28", 31)).toBe("2026-03-01");
    expect(invoiceDates("2026-02-01", 31, 10)).toEqual({ competence: "2026-02-01", closing_date: "2026-02-28", due_date: "2026-03-10" });
    expect(invoiceDates("2026-02-01", 30, 31)).toEqual({ competence: "2026-02-01", closing_date: "2026-02-28", due_date: "2026-02-28" });
  });
  it("virada de ano", () => {
    expect(purchaseCompetence("2026-12-20", 15)).toBe("2027-01-01");
    expect(invoiceDates("2026-12-01", 25, 5)).toEqual({ competence: "2026-12-01", closing_date: "2026-12-25", due_date: "2027-01-05" });
  });
  it("plano de 3x aloca uma parcela por competência", () => {
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: "2026-11-20", closingDay: 28, dueDay: 7 });
    expect(plan.map((p) => [p.idx, p.amount_cents, p.competence, p.due_date])).toEqual([
      [1, 10000, "2026-11-01", "2026-12-07"],
      [2, 10000, "2026-12-01", "2027-01-07"],
      [3, 10000, "2027-01-01", "2027-02-07"],
    ]);
  });
  it("permite corrigir a competência manualmente", () => {
    const plan = buildInstallmentPlan({ totalCents: 5000, installments: 1, purchasedOn: "2026-11-20", closingDay: 28, dueDay: 7, firstCompetence: "2027-01-15" });
    expect(plan[0].competence).toBe("2027-01-01");
  });
});

describe("faturas e limite", () => {
  it("compra de 300 em 3x gera dívida de 300; pagar 100 reduz a dívida para 200", () => {
    const invoices = [
      inv({ invoice_id: "a", competence: "2026-11-01", charges_cents: 10000 }),
      inv({ invoice_id: "b", competence: "2026-12-01", charges_cents: 10000 }),
      inv({ invoice_id: "c", competence: "2027-01-01", charges_cents: 10000 }),
    ];
    const card = { limit_cents: 100000, personal_limit_cents: 50000, limit_adjustment_cents: 0 };
    expect(cardPosition(card, invoices).debtCents).toBe(30000);
    expect(cardPosition(card, invoices).availableLimitCents).toBe(70000);
    invoices[0].paid_cents = 10000;
    const after = cardPosition(card, invoices);
    expect(after.debtCents).toBe(20000);
    expect(after.availableLimitCents).toBe(80000);
    expect(after.availablePersonalLimitCents).toBe(30000);
  });
  it("estorno reduz a dívida e ajuste manual de conciliação altera o limite", () => {
    const card = { limit_cents: 100000, personal_limit_cents: null, limit_adjustment_cents: -1500 };
    const pos = cardPosition(card, [inv({ charges_cents: 30000, credits_cents: 5000 })]);
    expect(pos.debtCents).toBe(25000);
    expect(pos.availableLimitCents).toBe(100000 - 25000 - 1500);
  });
  it("pagamento parcial deixa saldo devedor e status por data", () => {
    const i = inv({ charges_cents: 20000, paid_cents: 5000 });
    expect(invoiceStatus(i, "2026-11-04")).toBe("open");
    expect(invoiceStatus(i, "2026-11-05")).toBe("closed");
    expect(invoiceStatus(i, "2026-11-13")).toBe("overdue");
    expect(invoiceStatus({ ...i, paid_cents: 20000 }, "2026-11-13")).toBe("paid");
  });
});
