import { describe, expect, it } from "vitest";
import { checkPurchase, monthlyScore } from "@/lib/finance/discipline";
import { occurrenceDates } from "@/lib/finance/recurrence";
import { toCSV, centsForCSV } from "@/lib/finance/csv";

const now = new Date("2026-11-10T12:00:00Z");
const base = { installments: 1, planned: false, freeMoneyCents: 50000, categoryBudgetRemainingCents: null, strictMode: false, waitHours: 48, now };

describe("validador pré-compra", () => {
  it("essencial nunca é bloqueado, só alertado", () => {
    expect(checkPurchase({ ...base, amountCents: 10000, need: "essential" }).recommendation).toBe("ok");
    const r = checkPurchase({ ...base, amountCents: 90000, need: "essential" });
    expect(r.recommendation).toBe("alert");
  });
  it("não essencial acima do orçamento ou que prejudica a meta: não comprar", () => {
    expect(checkPurchase({ ...base, amountCents: 60000, need: "non_essential" }).recommendation).toBe("avoid");
    expect(checkPurchase({ ...base, amountCents: 6000, need: "non_essential", categoryBudgetRemainingCents: 5000 }).recommendation).toBe("avoid");
    expect(checkPurchase({ ...base, amountCents: 4000, need: "non_essential", categoryBudgetRemainingCents: 5000 }).recommendation).toBe("ok");
  });
  it("impulsiva exige espera de 48h", () => {
    const r = checkPurchase({ ...base, amountCents: 3000, need: "impulsive" });
    expect(r.recommendation).toBe("wait");
    expect(r.eligibleAt?.toISOString()).toBe("2026-11-12T12:00:00.000Z");
  });
  it("avalia total e parcela do mês", () => {
    const r = checkPurchase({ ...base, amountCents: 120000, installments: 12, need: "non_essential" });
    expect(r.monthImpactCents).toBe(10000);
    expect(r.futureCommitmentCents).toBe(110000);
    expect(r.recommendation).toBe("ok");
  });
});

describe("score mensal", () => {
  it("pesos 40/25/20/15 com tudo perfeito = 100", () => {
    const r = monthlyScore({
      goal: { minCents: 50000, contributedCents: 70000, paused: false },
      discretionary: { limitCents: 10000, spentCents: 5000 },
      invoices: { dueCount: 2, paidOnTimeCount: 2 },
      reviews: { weeksElapsed: 4, completed: 4 },
    });
    expect(r.score).toBe(100);
  });
  it("normaliza quando itens não se aplicam", () => {
    const r = monthlyScore({ goal: { minCents: 50000, contributedCents: 25000, paused: false }, discretionary: null, invoices: null, reviews: null });
    expect(r.applicableWeight).toBe(40);
    expect(r.score).toBe(50);
  });
  it("sem dados suficientes -> null", () => {
    expect(monthlyScore({ goal: null, discretionary: null, invoices: null, reviews: null }).score).toBeNull();
  });
  it("combinação parcial", () => {
    const r = monthlyScore({
      goal: { minCents: 50000, contributedCents: 50000, paused: false },
      discretionary: { limitCents: 10000, spentCents: 15000 },
      invoices: { dueCount: 1, paidOnTimeCount: 0 },
      reviews: { weeksElapsed: 2, completed: 1 },
    });
    // (1*40 + 0.5*25 + 0*20 + 0.5*15) / 100 = 60
    expect(r.score).toBe(60);
  });
});

describe("recorrências", () => {
  it("mensal ancorada no dia 31 não escorrega", () => {
    expect(occurrenceDates({ frequency: "monthly", start_on: "2026-01-31" }, "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30",
    ]);
  });
  it("respeita início da janela e data final", () => {
    expect(occurrenceDates({ frequency: "weekly", start_on: "2026-11-02", end_on: "2026-11-20" }, "2026-11-08", "2026-12-31")).toEqual(["2026-11-09", "2026-11-16"]);
  });
});

describe("CSV", () => {
  it("protege contra injeção de fórmula e mantém números negativos", () => {
    const csv = toCSV(["a", "b"], [["=HYPERLINK(1)", centsForCSV(-12345)], ['x;"y"', 1]]);
    expect(csv).toContain("'=HYPERLINK(1);-123,45");
    expect(csv).toContain('"x;""y""";1');
  });
});
