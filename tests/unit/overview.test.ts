import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/lib/db-types";
import { computeOverview } from "@/lib/finance/overview";
import { answer } from "@/lib/finance/assistant";
import { balances } from "@/lib/finance/ledger";
import { buildInstallmentPlan } from "@/lib/finance/cards";
import type { Account, Tx } from "@/lib/finance/types";

const today = "2026-11-10";

function fixture(): Snapshot {
  const accounts: Account[] = [
    { id: "inter", name: "Inter", kind: "checking", opening_balance_cents: 0, opening_date: "2026-11-01", active: true },
    { id: "cx", name: "Caixinha", kind: "savings", opening_balance_cents: 100000, opening_date: "2026-11-01", active: true },
  ];
  const transactions: Tx[] = [
    { id: "t1", kind: "income", status: "confirmed", occurred_on: "2026-11-02", amount_cents: 100000, account_id: "inter", source_id: "xp" },
    { id: "t2", kind: "expense", status: "confirmed", occurred_on: "2026-11-03", amount_cents: 20000, account_id: "inter", classification: "essential", category_id: "mercado" },
    { id: "t3", kind: "transfer", status: "confirmed", occurred_on: "2026-11-04", amount_cents: 50000, account_id: "inter", to_account_id: "cx" },
    { id: "t4", kind: "yield", status: "confirmed", occurred_on: "2026-11-05", amount_cents: 1000, account_id: "cx" },
    { id: "t5", kind: "income", status: "planned", occurred_on: "2026-11-20", amount_cents: 999900, account_id: "inter" },
  ];
  const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: "2026-11-06", closingDay: 28, dueDay: 7 });
  return {
    userId: "u",
    email: null,
    today,
    settings: { goal_min_cents: 50000, goal_ideal_cents: 60000, goal_paused: false, contribution_bps: 2000, horizon_days: null, essential_provision_cents: 0, impulse_wait_hours: 48, strict_mode: false, theme: "dark", onboarded_at: "x" },
    accounts,
    balances: balances(accounts, transactions),
    categories: [{ id: "mercado", name: "Mercado", kind: "expense", default_classification: "essential", is_professional: false, active: true }],
    sources: [{ id: "xp", name: "Service XP", color: "#35D49A", icon: "x", monthly_target_cents: null, active: true }],
    cards: [{ id: "nu", name: "Nubank", limit_cents: 100000, personal_limit_cents: null, limit_adjustment_cents: 0, closing_day: 28, due_day: 7, active: true }],
    invoices: plan.map((p) => ({ invoice_id: p.competence, card_id: "nu", card_name: "Nubank", competence: p.competence, closing_date: p.closing_date, due_date: p.due_date, charges_cents: p.amount_cents, fees_cents: 0, credits_cents: 0, paid_cents: 0 })),
    transactions,
    purchases: [{ id: "p", card_id: "nu", purchased_on: "2026-11-06", total_cents: 30000, installments_count: 3, category_id: null, source_id: null, classification: "non_essential", description: "Fone" }],
    installments: plan.map((p) => ({ purchase_id: "p", idx: p.idx, amount_cents: p.amount_cents, competence: p.competence, invoice_id: p.competence, classification: "non_essential", category_id: null, source_id: null, purchased_on: "2026-11-06" })),
    adjustments: [],
    savingsConfig: [],
    goals: [],
    budgets: [],
    rules: [],
    occurrences: [],
    reviews: [],
    weeklyReviews: [],
    payments: [],
    dismissed: new Set(),
  };
}

describe("visão geral do Início", () => {
  it("combina saldo, cartão, caixinha e meta sem dupla contagem", () => {
    const o = computeOverview(fixture(), today);
    expect(o.liquid).toBe(100000 - 20000 - 50000); // receita prevista não entra
    expect(o.savingsBalance).toBe(151000);
    expect(o.netContrib).toBe(50000); // rendimento não conta
    expect(o.debt).toBe(30000);
    expect(o.worth).toBe(30000 + 151000 - 30000);
    expect(o.incomeMonth).toBe(100000);
    expect(o.expensesCash).toBe(20000);
    expect(o.expensesCompetence).toBe(20000 + 10000); // só a parcela de novembro
    expect(o.avoidableCents).toBe(30000); // compra parcelada conta inteira no mês da decisão
    expect(o.free.obligationsCents).toBe(0); // fatura de nov vence em dez (fora do horizonte)
    expect(o.free.pendingGoalCents).toBe(0);
    expect(o.free.freeMoneyCents).toBe(30000);
    expect(o.free.dailyBudgetCents).toBe(Math.floor(30000 / 21));
    expect(o.cards[0].position.availableLimitCents).toBe(70000);
  });

  it("assistente responde com os números do usuário", () => {
    const s = fixture();
    const o = computeOverview(s, today);
    expect(answer("quanto posso gastar hoje?", s, o)).toContain("R$ 14,28");
    expect(answer("Como está minha meta?", s, o)).toContain("atingida");
    expect(answer("posso comprar algo de R$ 500?", s, o)).toContain("Melhor não agora");
    expect(answer("qual meu patrimônio", s, o)).toContain("R$ 1.510,00");
    expect(answer("xyz", s, o)).toContain("Ainda não sei");
    expect(answer("saldo", s, o)).toContain("Inter: R$\u00a0300,00");
    expect(answer("resumo", s, o)).toContain("recebido R$\u00a01.000,00");
  });
});
