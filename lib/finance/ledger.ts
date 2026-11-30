import { inRange, type ISODate } from "./dates";
import { sum, type Cents } from "./money";
import type { Account, InstallmentRow, Tx } from "./types";

/** Efeito de uma transação CONFIRMADA no saldo de uma conta (pernas contábeis). */
export function accountDelta(tx: Tx, accountId: string): Cents {
  if (tx.status !== "confirmed") return 0;
  let delta = 0;
  if (tx.account_id === accountId) {
    switch (tx.kind) {
      case "income":
      case "refund":
      case "yield":
        delta += tx.amount_cents;
        break;
      case "expense":
      case "card_payment":
      case "transfer":
        delta -= tx.amount_cents;
        break;
      case "adjustment":
        delta += (tx.direction === -1 ? -1 : 1) * tx.amount_cents;
        break;
    }
  }
  if (tx.kind === "transfer" && tx.to_account_id === accountId) delta += tx.amount_cents;
  return delta;
}

/** Saldo derivado: saldo inicial + lançamentos confirmados a partir da data inicial. */
export function accountBalance(account: Account, txs: Tx[], until?: ISODate): Cents {
  return (
    account.opening_balance_cents +
    sum(
      txs
        .filter((t) => t.occurred_on >= account.opening_date && (!until || t.occurred_on <= until))
        .map((t) => accountDelta(t, account.id)),
    )
  );
}

export function balances(accounts: Account[], txs: Tx[], until?: ISODate): Map<string, Cents> {
  return new Map(accounts.map((a) => [a.id, accountBalance(a, txs, until)]));
}

const LIQUID_KINDS = new Set(["checking", "cash"]);

/** Saldo líquido de contas: corrente + dinheiro. Exclui crédito, caixinha e investimentos. */
export function liquidBalance(accounts: Account[], balanceById: Map<string, Cents>): Cents {
  return sum(accounts.filter((a) => LIQUID_KINDS.has(a.kind)).map((a) => balanceById.get(a.id) ?? 0));
}

export function totalAssets(accounts: Account[], balanceById: Map<string, Cents>): Cents {
  return sum(accounts.map((a) => balanceById.get(a.id) ?? 0));
}

type Period = { from: ISODate; to: ISODate };
const confirmedIn = (t: Tx, p: Period) => t.status === "confirmed" && inRange(t.occurred_on, p.from, p.to);

export function isSavingsDeposit(t: Tx, savingsIds: Set<string>): boolean {
  return t.kind === "transfer" && !!t.to_account_id && savingsIds.has(t.to_account_id) && !savingsIds.has(t.account_id);
}

export function isSavingsWithdrawal(t: Tx, savingsIds: Set<string>): boolean {
  return t.kind === "transfer" && !!t.to_account_id && savingsIds.has(t.account_id) && !savingsIds.has(t.to_account_id);
}

/** Aportes - resgates no período. Saldo inicial e rendimentos NÃO contam. Pode ser negativo. */
export function netContributions(txs: Tx[], savingsIds: Set<string>, p: Period, goalId?: string): Cents {
  let total = 0;
  for (const t of txs) {
    if (!confirmedIn(t, p)) continue;
    if (goalId && t.goal_id !== goalId) continue;
    if (isSavingsDeposit(t, savingsIds)) total += t.amount_cents;
    else if (isSavingsWithdrawal(t, savingsIds)) total -= t.amount_cents;
  }
  return total;
}

export function savingsBreakdown(txs: Tx[], savingsIds: Set<string>, p: Period) {
  let deposits = 0;
  let withdrawals = 0;
  let yields = 0;
  for (const t of txs) {
    if (!confirmedIn(t, p)) continue;
    if (isSavingsDeposit(t, savingsIds)) deposits += t.amount_cents;
    else if (isSavingsWithdrawal(t, savingsIds)) withdrawals += t.amount_cents;
    else if (t.kind === "yield" && savingsIds.has(t.account_id)) yields += t.amount_cents;
  }
  return { deposits, withdrawals, yields, net: deposits - withdrawals };
}

/** Receita recebida (confirmada). Prevista não entra. */
export function incomeReceived(txs: Tx[], p: Period): Cents {
  return sum(txs.filter((t) => t.kind === "income" && confirmedIn(t, p)).map((t) => t.amount_cents));
}

export function incomeBySource(txs: Tx[], p: Period): Map<string | null, Cents> {
  const map = new Map<string | null, Cents>();
  for (const t of txs) {
    if (t.kind !== "income" || !confirmedIn(t, p)) continue;
    const key = t.source_id ?? null;
    map.set(key, (map.get(key) ?? 0) + t.amount_cents);
  }
  return map;
}

/**
 * Despesas por CAIXA no período: saídas de conta como despesa menos estornos.
 * Pagamento de fatura não é despesa (a despesa do cartão conta por competência nas parcelas).
 */
export function cashExpenses(txs: Tx[], p: Period): Cents {
  let total = 0;
  for (const t of txs) {
    if (!confirmedIn(t, p)) continue;
    if (t.kind === "expense") total += t.amount_cents;
    else if (t.kind === "refund") total -= t.amount_cents;
  }
  return total;
}

export interface CardCharges {
  installments: InstallmentRow[];
  /** juros e tarifas lançados, por competência */
  fees: { competence: ISODate; amount_cents: Cents }[];
  /** estornos de compras, por competência */
  refunds: { competence: ISODate; amount_cents: Cents }[];
}

/**
 * Despesas por COMPETÊNCIA no mês: despesas de conta do mês + cada parcela do cartão uma única vez
 * na competência da sua fatura + juros/tarifas - estornos.
 */
export function competenceExpenses(txs: Tx[], card: CardCharges, p: Period): Cents {
  const inP = (c: ISODate) => inRange(c, p.from, p.to);
  return (
    cashExpenses(txs, p) +
    sum(card.installments.filter((i) => inP(i.competence)).map((i) => i.amount_cents)) +
    sum(card.fees.filter((f) => inP(f.competence)).map((f) => f.amount_cents)) -
    sum(card.refunds.filter((f) => inP(f.competence)).map((f) => f.amount_cents))
  );
}

/** Gastos por classificação no período (conta por data + cartão por data da compra). */
export function spendingByClassification(txs: Tx[], installments: InstallmentRow[], p: Period) {
  const out = { essential: 0, non_essential: 0, impulsive: 0 } as Record<"essential" | "non_essential" | "impulsive", Cents>;
  for (const t of txs) {
    if (t.kind === "expense" && confirmedIn(t, p) && t.classification) out[t.classification] += t.amount_cents;
  }
  for (const i of installments) {
    if (inRange(i.purchased_on, p.from, p.to)) out[i.classification] += i.amount_cents;
  }
  return out;
}

/** Gastos por categoria no período (conta por data + compras de cartão pela data da compra). */
export function spendingByCategory(txs: Tx[], installments: InstallmentRow[], p: Period): Map<string | null, Cents> {
  const map = new Map<string | null, Cents>();
  const add = (k: string | null, v: Cents) => map.set(k, (map.get(k) ?? 0) + v);
  for (const t of txs) {
    if (!confirmedIn(t, p)) continue;
    if (t.kind === "expense") add(t.category_id ?? null, t.amount_cents);
  }
  for (const i of installments) {
    if (inRange(i.purchased_on, p.from, p.to)) add(i.category_id, i.amount_cents);
  }
  return map;
}

/**
 * Custos profissionais atribuídos a cada fonte (despesas de conta com fonte + parcelas de cartão com fonte,
 * por competência) e lucro gerencial = receitas recebidas - custos atribuídos no período.
 */
export function resultBySource(txs: Tx[], installments: InstallmentRow[], p: Period) {
  const income = incomeBySource(txs, p);
  const costs = new Map<string | null, Cents>();
  const add = (k: string | null, v: Cents) => costs.set(k, (costs.get(k) ?? 0) + v);
  for (const t of txs) {
    if (t.kind === "expense" && t.source_id && confirmedIn(t, p)) add(t.source_id, t.amount_cents);
    if (t.kind === "refund" && t.source_id && confirmedIn(t, p)) add(t.source_id, -t.amount_cents);
  }
  for (const i of installments) {
    if (i.source_id && inRange(i.competence, p.from, p.to)) add(i.source_id, i.amount_cents);
  }
  const keys = new Set([...income.keys(), ...costs.keys()]);
  return [...keys].map((key) => {
    const received = income.get(key) ?? 0;
    const cost = costs.get(key) ?? 0;
    return { sourceId: key, receivedCents: received, costCents: cost, resultCents: received - cost };
  });
}
