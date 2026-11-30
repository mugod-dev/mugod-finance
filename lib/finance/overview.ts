import type { Snapshot } from "../db-types";
import { addDays, diffDays, monthEnd, monthStart, weekStart, type ISODate } from "./dates";
import { cardPosition, currentOpenCompetence, invoiceOutstanding, invoiceStatus } from "./cards";
import {
  cashExpenses,
  competenceExpenses,
  incomeBySource,
  incomeReceived,
  liquidBalance,
  netContributions,
  savingsBreakdown,
  spendingByCategory,
  spendingByClassification,
  totalAssets,
} from "./ledger";
import { budgetStatus, freeMoney, horizonEnd, netWorth, obligationsUntil } from "./planning";
import { formatMoney, sum, type Cents } from "./money";
import { monthlyScore } from "./discipline";

export interface Alert {
  key: string;
  tone: "danger" | "warning" | "info";
  title: string;
  detail: string;
  href?: string;
}

export function savingsIds(s: Snapshot): Set<string> {
  return new Set(s.accounts.filter((a) => a.kind === "savings").map((a) => a.id));
}

export function cardCharges(s: Snapshot) {
  return {
    installments: s.installments,
    fees: s.adjustments.filter((a) => a.kind === "interest" || a.kind === "fee").map((a) => ({ competence: a.competence, amount_cents: a.amount_cents })),
    refunds: s.adjustments.filter((a) => a.kind === "refund").map((a) => ({ competence: a.competence, amount_cents: a.amount_cents })),
  };
}

/** Despesas previstas (lançamentos previstos + ocorrências pendentes de conta) para o cálculo de obrigações. */
export function plannedExpenses(s: Snapshot) {
  const ruleById = new Map(s.rules.map((r) => [r.id, r]));
  const planned = s.transactions
    .filter((t) => t.status === "planned" && t.kind === "expense")
    .map((t) => ({ id: t.id, due_on: t.occurred_on, amount_cents: t.amount_cents, label: t.description || "Despesa prevista" }));
  const occ = s.occurrences
    .filter((o) => o.status === "pending")
    .flatMap((o) => {
      const r = ruleById.get(o.rule_id);
      if (!r || r.kind !== "expense" || r.card_id) return [];
      return [{ id: o.id, due_on: o.due_on, amount_cents: o.amount_cents, label: r.name }];
    });
  return [...planned, ...occ];
}

export function computeOverview(s: Snapshot, today: ISODate = s.today) {
  const month = { from: monthStart(today), to: monthEnd(today) };
  const sav = savingsIds(s);
  const liquid = liquidBalance(s.accounts, s.balances);
  const assets = totalAssets(s.accounts, s.balances);
  const worth = netWorth(assets, s.invoices);
  const debt = Math.max(0, sum(s.invoices.map(invoiceOutstanding)));
  const savingsBalance = sum(s.accounts.filter((a) => a.kind === "savings").map((a) => s.balances.get(a.id) ?? 0));

  const netContrib = netContributions(s.transactions, sav, month);
  const byClass = spendingByClassification(s.transactions, s.installments, month);
  const end = horizonEnd(today, s.settings.horizon_days);
  const obligations = obligationsUntil(end, s.invoices, plannedExpenses(s));
  const free = freeMoney({
    today,
    liquidBalanceCents: liquid,
    obligations,
    settings: s.settings,
    // Provisão: essenciais lançados no mês (conta pela data, cartão pela parcela da competência).
    essentialSpentThisMonthCents:
      sum(s.transactions.filter((t) => t.kind === "expense" && t.status === "confirmed" && t.classification === "essential" && t.occurred_on >= month.from && t.occurred_on <= month.to).map((t) => t.amount_cents)) +
      sum(s.installments.filter((i) => i.classification === "essential" && i.competence === month.from).map((i) => i.amount_cents)),
    netContributionsThisMonthCents: netContrib,
  });

  const incomeMonth = incomeReceived(s.transactions, month);
  const expensesCash = cashExpenses(s.transactions, month);
  const expensesCompetence = competenceExpenses(s.transactions, cardCharges(s), month);
  const spentByCategory = spendingByCategory(s.transactions, s.installments, month);

  const cards = s.cards.map((card) => {
    const invoices = s.invoices.filter((i) => i.card_id === card.id);
    const openComp = currentOpenCompetence(today, card.closing_day);
    const current = invoices.find((i) => i.competence === openComp) ?? null;
    const closedUnpaid = invoices.filter((i) => {
      const st = invoiceStatus(i, today, openComp);
      return st === "closed" || st === "overdue";
    });
    return { card, position: cardPosition(card, invoices), current, closedUnpaid, openCompetence: openComp };
  });

  const monthBudgets = s.budgets
    .filter((b) => b.competence === month.from)
    .map((b) => {
      const spent = spentByCategory.get(b.category_id) ?? 0;
      return { ...b, spent_cents: spent, level: budgetStatus(b.limit_cents, spent) };
    });

  const savings = savingsBreakdown(s.transactions, sav, month);

  // Score do mês
  const categoryById = new Map(s.categories.map((c) => [c.id, c]));
  const discretionaryBudgets = monthBudgets.filter((b) => categoryById.get(b.category_id)?.default_classification !== "essential");
  const dueThisMonth = s.invoices.filter((i) => i.due_date >= month.from && i.due_date <= month.to && i.due_date < today && i.charges_cents + i.fees_cents - i.credits_cents > 0);
  const txById = new Map(s.transactions.map((t) => [t.id, t]));
  const paidOnTime = dueThisMonth.filter((i) => {
    const total = i.charges_cents + i.fees_cents - i.credits_cents;
    const paidByDue = sum(
      s.payments
        .filter((p) => p.invoice_id === i.invoice_id)
        .map((p) => txById.get(p.transaction_id))
        .filter((t) => t && t.occurred_on <= i.due_date)
        .map((t) => t!.amount_cents),
    );
    return paidByDue >= total;
  });
  const firstMonday = weekStart(month.from) < month.from ? addDays(weekStart(month.from), 7) : weekStart(month.from);
  const weeksElapsed = Math.max(0, Math.floor((diffDays(today, firstMonday) + 1) / 7));
  const reviewsDone = s.weeklyReviews.filter((w) => w.week_start >= firstMonday && w.week_start <= today).length;
  const score = monthlyScore({
    goal: { minCents: s.settings.goal_min_cents, contributedCents: netContrib, paused: s.settings.goal_paused },
    discretionary: discretionaryBudgets.length
      ? { limitCents: sum(discretionaryBudgets.map((b) => b.limit_cents)), spentCents: sum(discretionaryBudgets.map((b) => b.spent_cents)) }
      : null,
    invoices: dueThisMonth.length ? { dueCount: dueThisMonth.length, paidOnTimeCount: paidOnTime.length } : null,
    reviews: weeksElapsed > 0 ? { weeksElapsed, completed: Math.min(reviewsDone, weeksElapsed) } : null,
  });

  const avoidedCents = sum(
    s.reviews.filter((r) => r.decision === "avoided" && r.decided_at && r.decided_at.slice(0, 10) >= month.from).map((r) => r.amount_cents),
  );

  const alerts = buildAlerts(s, today, { free, obligations, monthBudgets, cards, netContrib });

  return {
    today,
    month,
    liquid,
    assets,
    worth,
    debt,
    savingsBalance,
    netContrib,
    savings,
    free,
    obligations,
    incomeMonth,
    incomeBySource: incomeBySource(s.transactions, month),
    expensesCash,
    expensesCompetence,
    byClass,
    avoidableCents: byClass.non_essential + byClass.impulsive,
    spentByCategory,
    cards,
    monthBudgets,
    score,
    avoidedCents,
    alerts: alerts.filter((a) => !s.dismissed.has(`alert:${a.key}`)),
  };
}

export type Overview = ReturnType<typeof computeOverview>;

function buildAlerts(
  s: Snapshot,
  today: ISODate,
  o: {
    free: ReturnType<typeof freeMoney>;
    obligations: ReturnType<typeof obligationsUntil>;
    monthBudgets: { category_id: string; limit_cents: Cents; spent_cents: Cents; level: string }[];
    cards: { card: { name: string }; closedUnpaid: { invoice_id: string; due_date: string }[] }[];
    netContrib: Cents;
  },
): Alert[] {
  const alerts: Alert[] = [];
  const catName = new Map(s.categories.map((c) => [c.id, c.name]));

  if (o.free.freeMoneyCents < 0) {
    alerts.push({
      key: `deficit:${monthStart(today)}`,
      tone: "danger",
      title: "Dinheiro livre negativo",
      detail: `Faltam ${formatMoney(-o.free.freeMoneyCents)} para cobrir obrigações, essenciais e a meta mínima até ${o.free.horizonEnd.split("-").reverse().join("/")}.`,
      href: "/",
    });
  }
  for (const inv of s.invoices) {
    const outstanding = invoiceOutstanding(inv);
    if (outstanding <= 0) continue;
    const days = diffDays(inv.due_date, today);
    if (days < 0 && inv.closing_date <= today) {
      alerts.push({ key: `overdue:${inv.invoice_id}`, tone: "danger", title: `Fatura ${inv.card_name} vencida`, detail: `${formatMoney(outstanding)} em aberto desde ${inv.due_date.split("-").reverse().join("/")}.`, href: `/cartoes/${inv.card_id}` });
    } else if (days >= 0 && days <= 5) {
      alerts.push({ key: `due:${inv.invoice_id}`, tone: "warning", title: `Fatura ${inv.card_name} vence ${days === 0 ? "hoje" : `em ${days} dia${days > 1 ? "s" : ""}`}`, detail: `${formatMoney(outstanding)} em aberto.`, href: `/cartoes/${inv.card_id}` });
    }
  }
  for (const b of o.monthBudgets) {
    if (b.level === "exceeded") {
      alerts.push({ key: `budget100:${b.category_id}:${monthStart(today)}`, tone: "danger", title: `Orçamento de ${catName.get(b.category_id) ?? "categoria"} estourado`, detail: `${formatMoney(b.spent_cents)} de ${formatMoney(b.limit_cents)}.`, href: "/orcamento" });
    } else if (b.level === "warning") {
      alerts.push({ key: `budget80:${b.category_id}:${monthStart(today)}`, tone: "warning", title: `80% do orçamento de ${catName.get(b.category_id) ?? "categoria"}`, detail: `${formatMoney(b.spent_cents)} de ${formatMoney(b.limit_cents)}.`, href: "/orcamento" });
    }
  }
  const occOverdue = s.occurrences.filter((x) => x.status === "pending" && x.due_on < today);
  if (occOverdue.length) {
    alerts.push({ key: `occ:${today}`, tone: "warning", title: `${occOverdue.length} conta${occOverdue.length > 1 ? "s" : ""} recorrente${occOverdue.length > 1 ? "s" : ""} sem confirmação`, detail: "Confirme o pagamento ou marque como pulada no calendário.", href: "/calendario" });
  }
  for (const cfg of s.savingsConfig) {
    if (!cfg.cdi_confirmed) {
      alerts.push({ key: `cdi:${cfg.id}`, tone: "info", title: "Rendimento da caixinha a confirmar", detail: cfg.cdi_percent ? `${String(cfg.cdi_percent).replace(".", ",")}% do CDI é provisório. Confirme no app do banco.` : "Informe o percentual do CDI da sua caixinha.", href: "/caixinha" });
    }
  }
  const ready = s.reviews.filter((r) => r.decision === "pending" && r.eligible_at && r.eligible_at <= new Date().toISOString());
  if (ready.length) {
    alerts.push({ key: `wait:${ready.map((r) => r.id).join(",").slice(0, 100)}`, tone: "info", title: "Espera concluída", detail: `${ready.length} item${ready.length > 1 ? "s" : ""} da lista de desejos pode${ready.length > 1 ? "m" : ""} ser decidido${ready.length > 1 ? "s" : ""}.`, href: "/disciplina" });
  }
  const last = s.weeklyReviews[0]?.week_start;
  if (!last || last < addDays(weekStart(today), -7)) {
    alerts.push({ key: `weekly:${weekStart(today)}`, tone: "info", title: "Revisão semanal pendente", detail: "Leva 5 minutos: confira lançamentos, faturas e metas.", href: "/disciplina" });
  }
  return alerts;
}
