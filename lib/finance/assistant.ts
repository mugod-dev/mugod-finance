import type { Snapshot } from "../db-types";
import { formatDate } from "./dates";
import { invoiceOutstanding } from "./cards";
import { checkPurchase } from "./discipline";
import { formatMoney, parseMoney } from "./money";
import type { Overview } from "./overview";

export const SUGGESTIONS = [
  "Qual é o meu saldo?",
  "Me dá um resumo do mês",
  "Quanto posso gastar hoje?",
  "Qual é meu dinheiro livre?",
  "Como está minha meta do mês?",
  "Quando vence a próxima fatura?",
  "Posso comprar algo de R$ 150?",
  "Quanto recebi este mês?",
  "Onde mais gastei este mês?",
  "Qual é meu patrimônio?",
  "Como está a caixinha?",
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Assistente determinístico: responde só com regras locais e os dados do próprio usuário.
 * Nada é enviado a serviços externos.
 */
export function answer(question: string, s: Snapshot, o: Overview): string {
  const q = norm(question);
  const has = (...words: string[]) => words.some((w) => q.includes(w));

  if (has("posso comprar", "vale comprar", "devo comprar")) {
    const match = question.match(/r?\$?\s*([\d.]+(?:,\d{1,2})?)/i);
    const cents = match ? parseMoney(match[1]) : null;
    if (!cents || cents <= 0) return "Diga o valor, por exemplo: “Posso comprar algo de R$ 150?”. Para uma análise completa, use o validador em Disciplina.";
    const r = checkPurchase({
      amountCents: cents,
      installments: 1,
      need: "non_essential",
      planned: false,
      freeMoneyCents: o.free.freeMoneyCents,
      categoryBudgetRemainingCents: null,
      strictMode: s.settings.strict_mode,
      waitHours: s.settings.impulse_wait_hours,
      now: new Date(),
    });
    const verdict = { ok: "Cabe.", alert: "Atenção.", avoid: "Melhor não agora.", wait: "Espere antes de decidir." }[r.recommendation];
    return `${verdict} Considerando como não essencial e à vista: seu dinheiro livre passaria de ${formatMoney(o.free.freeMoneyCents)} para ${formatMoney(r.freeMoneyAfterCents)}. ${r.reasons.join(" ")}`;
  }
  if (has("resumo")) {
    return [
      `Resumo do mês: recebido ${formatMoney(o.incomeMonth)}, gastos ${formatMoney(o.expensesCompetence)} (por competência).`,
      `Saldo nas contas ${formatMoney(o.liquid)} · caixinha ${formatMoney(o.savingsBalance)} · dívida no cartão ${formatMoney(o.debt)}.`,
      `Dinheiro livre ${formatMoney(o.free.freeMoneyCents)} (${formatMoney(o.free.dailyBudgetCents)}/dia). Aportes no mês ${formatMoney(o.netContrib)} de ${formatMoney(s.settings.goal_min_cents)}.`,
    ].join(" ");
  }
  if (has("saldo") && !has("livre", "fatura", "caixinha")) {
    const lines = s.accounts
      .filter((a) => a.active)
      .map((a) => `${a.name}: ${formatMoney(s.balances.get(a.id) ?? 0)}`);
    return `Saldos — ${lines.join(" · ")}. Total nas contas (sem caixinha): ${formatMoney(o.liquid)}.`;
  }
  if (has("gastar hoje", "por dia", "orcamento diario", "diario")) {
    return `Você pode gastar ${formatMoney(o.free.dailyBudgetCents)} por dia até ${formatDate(o.free.horizonEnd)} (${o.free.daysRemaining} dias). No cenário da meta ideal: ${formatMoney(o.free.ideal.dailyBudgetCents)}/dia.`;
  }
  if (has("dinheiro livre", "sobra", "livre")) {
    return `Dinheiro livre: ${formatMoney(o.free.freeMoneyCents)}. Conta: saldo líquido ${formatMoney(o.liquid)} − obrigações ${formatMoney(o.free.obligationsCents)} − essenciais a lançar ${formatMoney(o.free.essentialProvisionCents)} − meta mínima pendente ${formatMoney(o.free.pendingGoalCents)}.${o.free.freeMoneyCents < 0 ? " Está em déficit." : ""}`;
  }
  if (has("meta", "aporte", "aportei")) {
    const min = s.settings.goal_min_cents;
    const ideal = s.settings.goal_ideal_cents;
    if (s.settings.goal_paused) return `A meta está pausada. Aportes líquidos no mês: ${formatMoney(o.netContrib)}.`;
    return `Aportes líquidos no mês: ${formatMoney(o.netContrib)}. Mínima (${formatMoney(min)}): ${o.netContrib >= min ? "atingida" : `faltam ${formatMoney(min - o.netContrib)}`}. Ideal (${formatMoney(ideal)}): ${o.netContrib >= ideal ? "atingida" : `faltam ${formatMoney(ideal - o.netContrib)}`}.`;
  }
  if (has("fatura", "cartao", "cartoes")) {
    const next = s.invoices.filter((i) => invoiceOutstanding(i) > 0).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
    if (!next) return `Nenhuma fatura em aberto. Dívida total em cartões: ${formatMoney(o.debt)}.`;
    return `Próxima fatura: ${next.card_name}, ${formatMoney(invoiceOutstanding(next))} com vencimento em ${formatDate(next.due_date)}${next.due_date < s.today ? " (vencida!)" : ""}. Dívida total em cartões, incluindo parcelas futuras: ${formatMoney(o.debt)}.`;
  }
  if (has("recebi", "receita", "ganhei", "faturei", "renda")) {
    const top = [...o.incomeBySource.entries()].sort((a, b) => b[1] - a[1])[0];
    const name = top ? (s.sources.find((x) => x.id === top[0])?.name ?? "Sem fonte") : null;
    return `Você recebeu ${formatMoney(o.incomeMonth)} neste mês.${top ? ` A maior fonte foi ${name} com ${formatMoney(top[1])}.` : ""} Lembre: receita não é lucro.`;
  }
  if (has("gastei", "despesa", "gasto", "gastos")) {
    const top = [...o.spentByCategory.entries()].sort((a, b) => b[1] - a[1])[0];
    const name = top ? (top[0] ? (s.categories.find((c) => c.id === top[0])?.name ?? "Categoria") : "Sem categoria") : null;
    return `Despesas do mês: ${formatMoney(o.expensesCompetence)} por competência (${formatMoney(o.expensesCash)} saíram das contas).${top ? ` Maior categoria: ${name} com ${formatMoney(top[1])}.` : ""} Evitáveis: ${formatMoney(o.avoidableCents)}.`;
  }
  if (has("patrimonio", "quanto tenho")) {
    return `Patrimônio líquido: ${formatMoney(o.worth)} = ativos ${formatMoney(o.assets)} − dívidas no cartão ${formatMoney(o.debt)}.`;
  }
  if (has("caixinha", "reserva", "rendimento", "cdi")) {
    return `Caixinha: ${formatMoney(o.savingsBalance)}. No mês: aportes ${formatMoney(o.savings.deposits)}, resgates ${formatMoney(o.savings.withdrawals)}, rendimento informado ${formatMoney(o.savings.yields)}.`;
  }
  return `Ainda não sei responder isso. Experimente: ${SUGGESTIONS.slice(0, 4).join(" · ")}`;
}
