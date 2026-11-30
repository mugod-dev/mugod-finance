import { addDays, daysRemainingInclusive, monthEnd, type ISODate } from "./dates";
import { percentOf, sum, type Cents } from "./money";
import { invoiceOutstanding } from "./cards";
import type { InvoiceTotals, Settings } from "./types";

/** Data final do horizonte do dinheiro livre: fim do mês (padrão) ou N dias a partir de hoje. */
export function horizonEnd(today: ISODate, horizonDays: number | null): ISODate {
  return horizonDays ? addDays(today, horizonDays - 1) : monthEnd(today);
}

/** Patrimônio líquido = ativos (contas + caixinha + investimentos) - dívidas pendentes (inclui parcelas futuras). */
export function netWorth(totalAssetsCents: Cents, invoices: InvoiceTotals[]): Cents {
  const debt = Math.max(0, sum(invoices.map(invoiceOutstanding)));
  return totalAssetsCents - debt;
}

export interface Obligation {
  kind: "invoice" | "planned";
  label: string;
  due_on: ISODate;
  amount_cents: Cents;
  ref: string;
}

/**
 * Obrigações ainda não pagas com vencimento até o horizonte (inclui faturas vencidas).
 * Previsões de despesa (lançamentos previstos e ocorrências pendentes) também entram; receitas previstas não.
 */
export function obligationsUntil(
  end: ISODate,
  invoices: (InvoiceTotals & { card_name?: string })[],
  plannedExpenses: { id: string; due_on: ISODate; amount_cents: Cents; label: string }[],
): Obligation[] {
  const list: Obligation[] = [];
  for (const inv of invoices) {
    const outstanding = invoiceOutstanding(inv);
    if (outstanding > 0 && inv.due_date <= end) {
      list.push({
        kind: "invoice",
        label: `Fatura ${inv.card_name ?? "cartão"}`,
        due_on: inv.due_date,
        amount_cents: outstanding,
        ref: inv.invoice_id,
      });
    }
  }
  for (const p of plannedExpenses) {
    if (p.due_on <= end) list.push({ kind: "planned", label: p.label, due_on: p.due_on, amount_cents: p.amount_cents, ref: p.id });
  }
  return list.sort((a, b) => a.due_on.localeCompare(b.due_on));
}

export interface FreeMoneyInput {
  today: ISODate;
  liquidBalanceCents: Cents;
  obligations: Obligation[];
  settings: Pick<Settings, "goal_min_cents" | "goal_ideal_cents" | "goal_paused" | "essential_provision_cents" | "horizon_days">;
  /** Despesas essenciais já lançadas no mês (reduzem a provisão para não contar duas vezes). */
  essentialSpentThisMonthCents: Cents;
  /** Aportes - resgates já feitos no mês. */
  netContributionsThisMonthCents: Cents;
}

export interface FreeMoneyResult {
  horizonEnd: ISODate;
  obligationsCents: Cents;
  essentialProvisionCents: Cents;
  pendingGoalCents: Cents;
  /** Caixa seguro: saldo líquido - obrigações - provisão essencial (sem descontar a meta). */
  safeCashCents: Cents;
  freeMoneyCents: Cents;
  dailyBudgetCents: Cents;
  daysRemaining: number;
  ideal: { pendingGoalCents: Cents; freeMoneyCents: Cents; dailyBudgetCents: Cents };
}

export function freeMoney(input: FreeMoneyInput): FreeMoneyResult {
  const end = horizonEnd(input.today, input.settings.horizon_days);
  const obligationsCents = sum(input.obligations.map((o) => o.amount_cents));
  const essentialProvisionCents = Math.max(0, input.settings.essential_provision_cents - Math.max(0, input.essentialSpentThisMonthCents));
  const contributed = input.netContributionsThisMonthCents;
  const pending = (goal: Cents) => (input.settings.goal_paused ? 0 : Math.max(0, goal - contributed));
  const pendingGoalCents = pending(input.settings.goal_min_cents);
  const pendingIdeal = pending(input.settings.goal_ideal_cents);
  const safeCashCents = input.liquidBalanceCents - obligationsCents - essentialProvisionCents;
  const days = daysRemainingInclusive(input.today, end);
  const free = safeCashCents - pendingGoalCents;
  const freeIdeal = safeCashCents - pendingIdeal;
  return {
    horizonEnd: end,
    obligationsCents,
    essentialProvisionCents,
    pendingGoalCents,
    safeCashCents,
    freeMoneyCents: free,
    dailyBudgetCents: dailyBudget(free, days),
    daysRemaining: days,
    ideal: { pendingGoalCents: pendingIdeal, freeMoneyCents: freeIdeal, dailyBudgetCents: dailyBudget(freeIdeal, days) },
  };
}

/** Orçamento diário = max(0, dinheiro livre) / dias restantes (inclusivos), arredondado para baixo. */
export function dailyBudget(freeMoneyCents: Cents, daysRemaining: number): Cents {
  return Math.floor(Math.max(0, freeMoneyCents) / Math.max(1, daysRemaining));
}

/**
 * Sugestão de aporte = mínimo entre (percentual do recebimento), (restante da meta ideal) e (caixa seguro).
 * O caixa seguro já desconta obrigações e essenciais, e não desconta a própria meta de novo.
 * Caixa insuficiente -> zero. Nunca faz transferência real.
 */
export function contributionSuggestion(input: {
  receivedCents: Cents;
  contributionBps: number;
  goalIdealCents: Cents;
  netContributionsThisMonthCents: Cents;
  safeCashCents: Cents;
}): { suggestedCents: Cents; byPercentCents: Cents; idealRemainingCents: Cents; safeCashCents: Cents } {
  const byPercent = percentOf(Math.max(0, input.receivedCents), input.contributionBps);
  const idealRemaining = Math.max(0, input.goalIdealCents - input.netContributionsThisMonthCents);
  const safe = Math.max(0, input.safeCashCents);
  return {
    suggestedCents: Math.max(0, Math.min(byPercent, idealRemaining, safe)),
    byPercentCents: byPercent,
    idealRemainingCents: idealRemaining,
    safeCashCents: input.safeCashCents,
  };
}

export interface BudgetStatus {
  category_id: string;
  limit_cents: Cents;
  spent_cents: Cents;
  ratio: number;
  level: "ok" | "warning" | "exceeded";
}

/** Alertas de orçamento em 80% e 100%. */
export function budgetStatus(limitCents: Cents, spentCents: Cents): BudgetStatus["level"] {
  if (spentCents >= limitCents) return "exceeded";
  if (spentCents * 10 >= limitCents * 8) return "warning";
  return "ok";
}

/**
 * Projeção opcional da caixinha com taxa ANUAL informada (bruta, antes de impostos).
 * Juros compostos mensais equivalentes: (1 + a)^(1/12) - 1. Resultado em centavos, arredondado para baixo.
 * É hipótese, não promessa: não usa cotação de CDI.
 */
export function projectSavings(balanceCents: Cents, annualRateBps: number, months: number): { month: number; balanceCents: Cents }[] {
  const monthly = Math.pow(1 + annualRateBps / 10000, 1 / 12) - 1;
  const out: { month: number; balanceCents: Cents }[] = [];
  for (let m = 1; m <= months; m++) {
    out.push({ month: m, balanceCents: Math.floor(balanceCents * Math.pow(1 + monthly, m)) });
  }
  return out;
}
