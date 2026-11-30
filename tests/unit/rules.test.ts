import { describe, expect, it } from "vitest";
import { accountBalance, balances, cashExpenses, competenceExpenses, liquidBalance, netContributions, resultBySource, totalAssets } from "@/lib/finance/ledger";
import { netWorth, freeMoney, contributionSuggestion, obligationsUntil, dailyBudget, budgetStatus, projectSavings } from "@/lib/finance/planning";
import { buildInstallmentPlan } from "@/lib/finance/cards";
import type { Account, InvoiceTotals, Tx } from "@/lib/finance/types";

const today = "2026-11-10";
const month = { from: "2026-11-01", to: "2026-11-30" };
const inter: Account = { id: "inter", name: "Inter", kind: "checking", opening_balance_cents: 0, opening_date: "2026-11-01", active: true };
const nubank: Account = { id: "nu", name: "Nubank", kind: "checking", opening_balance_cents: 0, opening_date: "2026-11-01", active: true };
const caixinha: Account = { id: "cx", name: "Caixinha", kind: "savings", opening_balance_cents: 100000, opening_date: "2026-11-01", active: true };
const accounts = [inter, nubank, caixinha];
const savings = new Set(["cx"]);

let n = 0;
const tx = (t: Partial<Tx> & Pick<Tx, "kind" | "amount_cents" | "account_id">): Tx => ({
  id: `t${++n}`,
  status: "confirmed",
  occurred_on: today,
  ...t,
});

function invoicesFromPlan(plan: ReturnType<typeof buildInstallmentPlan>): InvoiceTotals[] {
  return plan.map((p) => ({
    invoice_id: p.competence,
    card_id: "card",
    competence: p.competence,
    closing_date: p.closing_date,
    due_date: p.due_date,
    charges_cents: p.amount_cents,
    fees_cents: 0,
    credits_cents: 0,
    paid_cents: 0,
  }));
}

const worth = (txs: Tx[], invoices: InvoiceTotals[] = []) => netWorth(totalAssets(accounts, balances(accounts, txs)), invoices);

describe("testes obrigatórios (BUSINESS_RULES §9)", () => {
  it("receita 1000 -> saldo +1000; receita prevista não altera saldo", () => {
    const txs = [tx({ kind: "income", amount_cents: 100000, account_id: "inter", source_id: "xp" })];
    expect(accountBalance(inter, txs)).toBe(100000);
    txs.push(tx({ kind: "income", amount_cents: 50000, account_id: "inter", status: "planned" }));
    expect(accountBalance(inter, txs)).toBe(100000);
  });

  it("transferência 200 -> patrimônio inalterado e não é receita/despesa", () => {
    const base = [tx({ kind: "income", amount_cents: 100000, account_id: "inter" })];
    const before = worth(base);
    const after = [...base, tx({ kind: "transfer", amount_cents: 20000, account_id: "inter", to_account_id: "nu" })];
    expect(worth(after)).toBe(before);
    expect(accountBalance(inter, after)).toBe(80000);
    expect(accountBalance(nubank, after)).toBe(20000);
    expect(cashExpenses(after, month)).toBe(0);
  });

  it("compra 300 em 3x -> dívida 300 e três parcelas de 100; não reduz caixa", () => {
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: today, closingDay: 28, dueDay: 7 });
    expect(plan.map((p) => p.amount_cents)).toEqual([10000, 10000, 10000]);
    const txs = [tx({ kind: "income", amount_cents: 100000, account_id: "inter" })];
    const invoices = invoicesFromPlan(plan);
    expect(accountBalance(inter, txs)).toBe(100000);
    expect(worth(txs, invoices)).toBe(worth(txs) - 30000);
  });

  it("pagar 100 -> caixa -100 e dívida -100, sem nova despesa", () => {
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: today, closingDay: 28, dueDay: 7 });
    const invoices = invoicesFromPlan(plan);
    const txs = [tx({ kind: "income", amount_cents: 100000, account_id: "inter" })];
    const worthBefore = worth(txs, invoices);
    const installments = plan.map((p) => ({
      purchase_id: "p", idx: p.idx, amount_cents: p.amount_cents, competence: p.competence, invoice_id: p.competence,
      classification: "non_essential" as const, category_id: null, source_id: null, purchased_on: today,
    }));
    const expensesBefore = competenceExpenses(txs, { installments, fees: [], refunds: [] }, month);

    txs.push(tx({ kind: "card_payment", amount_cents: 10000, account_id: "inter" }));
    invoices[0].paid_cents = 10000;

    expect(accountBalance(inter, txs)).toBe(90000);
    expect(worth(txs, invoices)).toBe(worthBefore); // caixa -100 e dívida -100
    expect(cashExpenses(txs, month)).toBe(0);
    expect(competenceExpenses(txs, { installments, fees: [], refunds: [] }, month)).toBe(expensesBefore);
    expect(expensesBefore).toBe(10000); // só a parcela da competência de novembro
  });

  it("aporte 500 -> meta mínima atingida e patrimônio inalterado; rendimento 10 -> patrimônio +10 e meta inalterada; resgate 100 -> aporte líquido 400", () => {
    const txs = [tx({ kind: "income", amount_cents: 200000, account_id: "inter" })];
    const w0 = worth(txs);
    txs.push(tx({ kind: "transfer", amount_cents: 50000, account_id: "inter", to_account_id: "cx" }));
    expect(netContributions(txs, savings, month)).toBe(50000);
    expect(netContributions(txs, savings, month)).toBeGreaterThanOrEqual(50000);
    expect(worth(txs)).toBe(w0);

    txs.push(tx({ kind: "yield", amount_cents: 1000, account_id: "cx" }));
    expect(worth(txs)).toBe(w0 + 1000);
    expect(netContributions(txs, savings, month)).toBe(50000);

    txs.push(tx({ kind: "transfer", amount_cents: 10000, account_id: "cx", to_account_id: "inter" }));
    expect(netContributions(txs, savings, month)).toBe(40000);
    expect(worth(txs)).toBe(w0 + 1000);
  });

  it("saldo inicial da caixinha não conta como aporte", () => {
    expect(netContributions([], savings, month)).toBe(0);
    expect(accountBalance(caixinha, [])).toBe(100000);
  });

  it("atualização e exclusão recalculam totais (saldo é sempre derivado)", () => {
    const income = tx({ kind: "income", amount_cents: 100000, account_id: "inter" });
    const expense = tx({ kind: "expense", amount_cents: 30000, account_id: "inter", classification: "essential" });
    let txs = [income, expense];
    expect(accountBalance(inter, txs)).toBe(70000);
    txs = [income, { ...expense, amount_cents: 25000 }];
    expect(accountBalance(inter, txs)).toBe(75000);
    txs = [income];
    expect(accountBalance(inter, txs)).toBe(100000);
  });

  it("lançamentos anteriores ao saldo inicial datado não contam", () => {
    const old = tx({ kind: "income", amount_cents: 5000, account_id: "inter", occurred_on: "2026-10-31" });
    expect(accountBalance(inter, [old])).toBe(0);
  });
});

describe("dinheiro livre, orçamento diário e sugestão de aporte", () => {
  const settings = { goal_min_cents: 50000, goal_ideal_cents: 60000, goal_paused: false, essential_provision_cents: 80000, horizon_days: null };

  it("desconta obrigações, provisão essencial e meta pendente sem sobreposição", () => {
    const invoices: InvoiceTotals[] = [
      { invoice_id: "a", card_id: "c", competence: "2026-11-01", closing_date: "2026-11-05", due_date: "2026-11-15", charges_cents: 40000, fees_cents: 0, credits_cents: 0, paid_cents: 10000 },
      { invoice_id: "b", card_id: "c", competence: "2026-12-01", closing_date: "2026-12-05", due_date: "2026-12-15", charges_cents: 40000, fees_cents: 0, credits_cents: 0, paid_cents: 0 },
    ];
    const obligations = obligationsUntil("2026-11-30", invoices, [{ id: "o", due_on: "2026-11-20", amount_cents: 5000, label: "Internet" }]);
    expect(obligations.map((o) => o.amount_cents)).toEqual([30000, 5000]);
    const r = freeMoney({
      today,
      liquidBalanceCents: 300000,
      obligations,
      settings,
      essentialSpentThisMonthCents: 30000,
      netContributionsThisMonthCents: 20000,
    });
    expect(r.obligationsCents).toBe(35000);
    expect(r.essentialProvisionCents).toBe(50000);
    expect(r.pendingGoalCents).toBe(30000);
    expect(r.safeCashCents).toBe(300000 - 35000 - 50000);
    expect(r.freeMoneyCents).toBe(300000 - 35000 - 50000 - 30000);
    expect(r.daysRemaining).toBe(21);
    expect(r.dailyBudgetCents).toBe(Math.floor(185000 / 21));
    expect(r.ideal.freeMoneyCents).toBe(300000 - 35000 - 50000 - 40000);
  });

  it("mostra déficit negativo e orçamento diário zero", () => {
    const r = freeMoney({ today, liquidBalanceCents: 10000, obligations: [], settings, essentialSpentThisMonthCents: 0, netContributionsThisMonthCents: 0 });
    expect(r.freeMoneyCents).toBe(10000 - 80000 - 50000);
    expect(r.dailyBudgetCents).toBe(0);
    expect(dailyBudget(-1, 5)).toBe(0);
  });

  it("meta pausada não entra no dinheiro livre", () => {
    const r = freeMoney({ today, liquidBalanceCents: 100000, obligations: [], settings: { ...settings, goal_paused: true }, essentialSpentThisMonthCents: 0, netContributionsThisMonthCents: 0 });
    expect(r.pendingGoalCents).toBe(0);
  });

  it("R$ 250 recebidos com caixa seguro suficiente -> R$ 50 sugeridos", () => {
    expect(contributionSuggestion({ receivedCents: 25000, contributionBps: 2000, goalIdealCents: 60000, netContributionsThisMonthCents: 0, safeCashCents: 500000 }).suggestedCents).toBe(5000);
  });
  it("limitada ao restante da meta ideal e ao caixa seguro; caixa insuficiente -> zero", () => {
    expect(contributionSuggestion({ receivedCents: 500000, contributionBps: 2000, goalIdealCents: 60000, netContributionsThisMonthCents: 55000, safeCashCents: 500000 }).suggestedCents).toBe(5000);
    expect(contributionSuggestion({ receivedCents: 500000, contributionBps: 2000, goalIdealCents: 60000, netContributionsThisMonthCents: 0, safeCashCents: 3000 }).suggestedCents).toBe(3000);
    expect(contributionSuggestion({ receivedCents: 25000, contributionBps: 2000, goalIdealCents: 60000, netContributionsThisMonthCents: 0, safeCashCents: -100 }).suggestedCents).toBe(0);
  });
});

describe("relatórios por fonte, orçamento e projeção", () => {
  it("lucro gerencial = receitas recebidas - custos atribuídos", () => {
    const txs = [
      tx({ kind: "income", amount_cents: 100000, account_id: "inter", source_id: "xp" }),
      tx({ kind: "expense", amount_cents: 20000, account_id: "inter", source_id: "xp", classification: "essential" }),
    ];
    const installments = [{ purchase_id: "p", idx: 1, amount_cents: 5000, competence: "2026-11-01", invoice_id: "i", classification: "essential" as const, category_id: null, source_id: "xp", purchased_on: today }];
    expect(resultBySource(txs, installments, month)).toEqual([{ sourceId: "xp", receivedCents: 100000, costCents: 25000, resultCents: 75000 }]);
  });
  it("orçamento alerta em 80% e 100%", () => {
    expect(budgetStatus(10000, 7999)).toBe("ok");
    expect(budgetStatus(10000, 8000)).toBe("warning");
    expect(budgetStatus(10000, 10000)).toBe("exceeded");
  });
  it("saldo líquido exclui caixinha", () => {
    const txs = [tx({ kind: "income", amount_cents: 1000, account_id: "inter" })];
    expect(liquidBalance(accounts, balances(accounts, txs))).toBe(1000);
  });
  it("projeção usa taxa anual informada (12 meses ≈ taxa anual)", () => {
    const p = projectSavings(100000, 1200, 12);
    expect(p).toHaveLength(12);
    expect(p[11].balanceCents).toBeGreaterThanOrEqual(111999);
    expect(p[11].balanceCents).toBeLessThanOrEqual(112000);
  });
});
