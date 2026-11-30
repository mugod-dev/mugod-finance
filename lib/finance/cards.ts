import { addMonths, daysInMonth, monthStart, parts, toISO, type ISODate } from "./dates";
import { sum, type Cents } from "./money";
import type { InvoiceTotals } from "./types";

/**
 * Divide o total em n parcelas que somam EXATAMENTE o total.
 * Os centavos que sobram vão para as primeiras parcelas (R$ 100,00 em 3x = 33,34 + 33,33 + 33,33).
 */
export function splitInstallments(totalCents: Cents, n: number): Cents[] {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) throw new Error("Total deve ser positivo");
  if (!Number.isInteger(n) || n < 1 || n > 48) throw new Error("Parcelas devem ficar entre 1 e 48");
  if (totalCents < n) throw new Error("Cada parcela precisa ter ao menos 1 centavo");
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0));
}

function clampDay(y: number, m: number, day: number): number {
  return Math.min(day, daysInMonth(y, m));
}

/** Datas de fechamento e vencimento da fatura de uma competência (mês de fechamento). */
export function invoiceDates(competence: ISODate, closingDay: number, dueDay: number) {
  const { y, m } = parts(competence);
  const closing = toISO(y, m, clampDay(y, m, closingDay));
  let due: ISODate;
  if (dueDay > closingDay) {
    due = toISO(y, m, clampDay(y, m, dueDay));
    if (due < closing) due = closing;
  } else {
    const next = addMonths(toISO(y, m, 1), 1);
    const np = parts(next);
    due = toISO(np.y, np.m, clampDay(np.y, np.m, dueDay));
  }
  return { competence: toISO(y, m, 1), closing_date: closing, due_date: due };
}

/**
 * Competência da fatura em que cai uma compra.
 * Compra ANTES do dia de fechamento entra na fatura que fecha neste mês;
 * no dia do fechamento ou depois, entra na fatura do mês seguinte.
 * Fechamento em dia inexistente (ex.: 31 em fevereiro) usa o último dia do mês.
 */
export function purchaseCompetence(purchasedOn: ISODate, closingDay: number): ISODate {
  const { y, m, d } = parts(purchasedOn);
  const closing = clampDay(y, m, closingDay);
  const start = toISO(y, m, 1);
  return d < closing ? start : addMonths(start, 1);
}

export interface PlannedInstallment {
  idx: number;
  amount_cents: Cents;
  competence: ISODate;
  closing_date: ISODate;
  due_date: ISODate;
}

export function buildInstallmentPlan(input: {
  totalCents: Cents;
  installments: number;
  purchasedOn: ISODate;
  closingDay: number;
  dueDay: number;
  /** Correção manual da competência da 1ª parcela. */
  firstCompetence?: ISODate | null;
}): PlannedInstallment[] {
  const amounts = splitInstallments(input.totalCents, input.installments);
  const first = input.firstCompetence ? monthStart(input.firstCompetence) : purchaseCompetence(input.purchasedOn, input.closingDay);
  return amounts.map((amount, i) => ({
    idx: i + 1,
    amount_cents: amount,
    ...invoiceDates(addMonths(first, i), input.closingDay, input.dueDay),
  }));
}

export type InvoiceStatus = "open" | "future" | "closed" | "overdue" | "paid";

export function invoiceOutstanding(inv: Pick<InvoiceTotals, "charges_cents" | "fees_cents" | "credits_cents" | "paid_cents">): Cents {
  return inv.charges_cents + inv.fees_cents - inv.credits_cents - inv.paid_cents;
}

export function invoiceTotal(inv: Pick<InvoiceTotals, "charges_cents" | "fees_cents" | "credits_cents">): Cents {
  return inv.charges_cents + inv.fees_cents - inv.credits_cents;
}

/** Fatura é "fechada" a partir do dia de fechamento (inclusive), igual à regra do banco. */
export function isInvoiceClosed(inv: Pick<InvoiceTotals, "closing_date">, today: ISODate): boolean {
  return inv.closing_date <= today;
}

export function invoiceStatus(inv: InvoiceTotals, today: ISODate, currentOpenCompetence?: ISODate | null): InvoiceStatus {
  const outstanding = invoiceOutstanding(inv);
  if (isInvoiceClosed(inv, today)) {
    if (outstanding <= 0) return "paid";
    return today > inv.due_date ? "overdue" : "closed";
  }
  if (currentOpenCompetence && inv.competence > currentOpenCompetence) return "future";
  return "open";
}

/** Competência da fatura aberta hoje para um cartão. */
export function currentOpenCompetence(today: ISODate, closingDay: number): ISODate {
  return purchaseCompetence(today, closingDay);
}

export interface CardPosition {
  /** Dívida total: faturas abertas, fechadas e parcelas futuras ainda não pagas. */
  debtCents: Cents;
  /** Crédito a favor (pagamento/estorno acima do devido). */
  creditCents: Cents;
  availableLimitCents: Cents;
  availablePersonalLimitCents: Cents | null;
}

export function cardPosition(
  card: { limit_cents: Cents; personal_limit_cents: Cents | null; limit_adjustment_cents: Cents },
  invoices: InvoiceTotals[],
): CardPosition {
  const net = sum(invoices.map(invoiceOutstanding));
  const debt = Math.max(0, net);
  return {
    debtCents: debt,
    creditCents: Math.max(0, -net),
    availableLimitCents: card.limit_cents - debt + card.limit_adjustment_cents,
    availablePersonalLimitCents:
      card.personal_limit_cents === null ? null : card.personal_limit_cents - debt + card.limit_adjustment_cents,
  };
}

/** Lista de competências: a fatura aberta e as próximas `months` faturas. */
export function upcomingCompetences(today: ISODate, closingDay: number, months = 12): ISODate[] {
  const first = currentOpenCompetence(today, closingDay);
  return Array.from({ length: months + 1 }, (_, i) => addMonths(first, i));
}
