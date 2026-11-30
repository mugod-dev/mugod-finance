import Link from "next/link";
import { AlertList } from "@/components/alerts";
import { BarList } from "@/components/bar-list";
import { QuickButtons } from "@/components/nav";
import { Badge, Card, CardTitle, Empty, Money, Progress, Stat } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { formatDate, formatMonthTitle } from "@/lib/finance/dates";
import { invoiceOutstanding } from "@/lib/finance/cards";
import { formatMoney } from "@/lib/finance/money";
import { computeOverview } from "@/lib/finance/overview";

export default async function InicioPage() {
  const s = await getSnapshot();
  const o = computeOverview(s);
  const sourceName = new Map(s.sources.map((x) => [x.id, x]));
  const incomeItems = [...o.incomeBySource.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, cents]) => ({ label: id ? (sourceName.get(id)?.name ?? "Fonte") : "Sem fonte", cents, color: id ? sourceName.get(id)?.color : "var(--muted)" }));
  const min = s.settings.goal_min_cents;
  const ideal = s.settings.goal_ideal_cents;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-sm text-muted">{formatMonthTitle(o.today)}</p>
        <h1 className="sr-only">Início</h1>
      </header>

      <Card className="border-pos/30">
        <p className="text-sm text-muted">Dinheiro livre até {formatDate(o.free.horizonEnd)}</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight">
          <Money cents={o.free.freeMoneyCents} tone={o.free.freeMoneyCents < 0 ? "neg" : undefined} />
        </p>
        {o.free.freeMoneyCents < 0 && <p className="mt-1 text-sm font-medium text-neg">Déficit: faltam {formatMoney(-o.free.freeMoneyCents)}.</p>}
        <p className="mt-2 text-sm">
          Pode gastar <strong className="tabular">{formatMoney(o.free.dailyBudgetCents)}</strong> por dia nos próximos {o.free.daysRemaining} dia{o.free.daysRemaining > 1 ? "s" : ""}.
        </p>
        <details className="mt-3 text-sm">
          <summary className="min-h-11 cursor-pointer content-center text-info">Como esse valor é calculado</summary>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            <dt className="text-muted">Saldo líquido das contas</dt><dd className="tabular text-right">{formatMoney(o.liquid)}</dd>
            <dt className="text-muted">− Obrigações até {formatDate(o.free.horizonEnd)}</dt><dd className="tabular text-right">{formatMoney(o.free.obligationsCents)}</dd>
            <dt className="text-muted">− Essenciais ainda não lançados</dt><dd className="tabular text-right">{formatMoney(o.free.essentialProvisionCents)}</dd>
            <dt className="text-muted">− Meta mínima pendente</dt><dd className="tabular text-right">{formatMoney(o.free.pendingGoalCents)}</dd>
            <dt className="font-medium">= Dinheiro livre</dt><dd className="tabular text-right font-medium">{formatMoney(o.free.freeMoneyCents)}</dd>
          </dl>
          <p className="mt-2 text-muted">
            Cenário meta ideal: {formatMoney(o.free.ideal.freeMoneyCents)} ({formatMoney(o.free.ideal.dailyBudgetCents)}/dia). Receitas previstas não entram.
          </p>
        </details>
      </Card>

      <QuickButtons />

      <AlertList alerts={o.alerts} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Saldo líquido" cents={o.liquid} hint="Contas, sem caixinha e crédito" /></Card>
        <Card><Stat label="Recebido no mês" cents={o.incomeMonth} /></Card>
        <Card><Stat label="Despesas do mês" cents={o.expensesCompetence} hint={`Caixa: ${formatMoney(o.expensesCash)}`} /></Card>
        <Card><Stat label="Patrimônio líquido" cents={o.worth} hint={`Dívida no cartão: ${formatMoney(o.debt)}`} /></Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle action={<Link href="/metas" className="text-sm text-info">Metas</Link>}>Aportes do mês</CardTitle>
          <p className="text-2xl font-semibold"><Money cents={o.netContrib} /></p>
          <p className="text-xs text-muted">Aportes − resgates. Rendimento e saldo inicial não contam.</p>
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <div className="mb-1 flex justify-between text-sm"><span>Mínima {formatMoney(min)}</span><span className="tabular">{min > 0 ? Math.round((o.netContrib / min) * 100) : 0}%</span></div>
              <Progress value={min > 0 ? o.netContrib / min : 0} label="Progresso da meta mínima" />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm"><span>Ideal {formatMoney(ideal)}</span><span className="tabular">{ideal > 0 ? Math.round((o.netContrib / ideal) * 100) : 0}%</span></div>
              <Progress value={ideal > 0 ? o.netContrib / ideal : 0} label="Progresso da meta ideal" tone="warn" />
            </div>
          </div>
          {s.settings.goal_paused && <p className="mt-2 text-sm text-warn">Meta pausada neste mês.</p>}
        </Card>

        <Card>
          <CardTitle action={<Link href="/cartoes" className="text-sm text-info">Cartões</Link>}>Cartões</CardTitle>
          {o.cards.length === 0 ? (
            <Empty title="Nenhum cartão cadastrado" />
          ) : (
            <ul className="flex flex-col gap-3">
              {o.cards.map(({ card, position, current, closedUnpaid }) => (
                <li key={card.id} className="flex items-center justify-between gap-3">
                  <div>
                    <Link href={`/cartoes/${card.id}`} className="font-medium hover:underline">{card.name}</Link>
                    <p className="text-xs text-muted">
                      Fatura atual {formatMoney(current ? invoiceOutstanding(current) : 0)}
                      {closedUnpaid.length > 0 && ` · fechada a pagar ${formatMoney(closedUnpaid.reduce((a, i) => a + invoiceOutstanding(i), 0))}`}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="tabular">{formatMoney(position.availableLimitCents)}</p>
                    <p className="text-xs text-muted">disponível</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle action={<Link href="/receitas" className="text-sm text-info">Receitas</Link>}>Receitas por fonte</CardTitle>
          {incomeItems.length === 0 ? <Empty title="Nenhuma receita recebida neste mês" /> : <BarList items={incomeItems} />}
        </Card>

        <Card>
          <CardTitle action={<Link href="/disciplina" className="text-sm text-info">Disciplina</Link>}>Gastos evitáveis do mês</CardTitle>
          <p className="text-2xl font-semibold"><Money cents={o.avoidableCents} /></p>
          <p className="text-sm text-muted">
            Não essenciais {formatMoney(o.byClass.non_essential)} · impulsivos {formatMoney(o.byClass.impulsive)}
          </p>
          <p className="mt-2 text-sm">
            Compras evitadas: <strong className="tabular">{formatMoney(o.avoidedCents)}</strong>
            <span className="text-muted"> (métrica de comportamento, não é saldo)</span>
          </p>
          {o.score.score !== null && (
            <p className="mt-2 text-sm">Score de disciplina: <Badge tone={o.score.score >= 70 ? "pos" : o.score.score >= 40 ? "warn" : "neg"}>{o.score.score}/100</Badge></p>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle action={<Link href="/calendario" className="text-sm text-info">Calendário</Link>}>Próximas contas</CardTitle>
        {o.obligations.length === 0 ? (
          <Empty title="Nada a pagar até o fim do horizonte" />
        ) : (
          <ul className="divide-y divide-line">
            {o.obligations.slice(0, 8).map((ob) => (
              <li key={`${ob.kind}-${ob.ref}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <p>{ob.label}</p>
                  <p className="text-xs text-muted">
                    {ob.due_on < o.today ? <span className="text-neg">Vencida em {formatDate(ob.due_on)}</span> : `Vence ${formatDate(ob.due_on)}`}
                    {ob.kind === "planned" && " · previsto"}
                  </p>
                </div>
                <Money cents={ob.amount_cents} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
