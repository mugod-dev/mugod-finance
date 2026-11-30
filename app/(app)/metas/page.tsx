import type { Metadata } from "next";
import { Badge, Card, CardTitle, Empty, Money, PageHeader, Progress, Table, td, th } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { addMonths, diffDays, formatDate, formatMonth, monthEnd, monthStart } from "@/lib/finance/dates";
import { netContributions } from "@/lib/finance/ledger";
import { formatMoney } from "@/lib/finance/money";
import { computeOverview, savingsIds } from "@/lib/finance/overview";
import { GoalForms, MonthlyGoalForm } from "./goal-forms";

export const metadata: Metadata = { title: "Metas" };

export default async function MetasPage() {
  const s = await getSnapshot();
  const o = computeOverview(s);
  const ids = savingsIds(s);
  const min = s.settings.goal_min_cents;
  const ideal = s.settings.goal_ideal_cents;
  const history = Array.from({ length: 12 }, (_, i) => addMonths(monthStart(s.today), -i)).map((m) => {
    const net = netContributions(s.transactions, ids, { from: m, to: monthEnd(m) });
    return { month: m, net, hitMin: min > 0 && net >= min, hitIdeal: ideal > 0 && net >= ideal };
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Metas" subtitle="Meta mensal = aportes − resgates na caixinha no mês. Saldo inicial e rendimentos não contam." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>Este mês</CardTitle>
          <p className="text-3xl font-semibold"><Money cents={o.netContrib} /></p>
          <div className="mt-4 flex flex-col gap-3 text-sm">
            <div>
              <div className="mb-1 flex justify-between"><span>Mínima {formatMoney(min)}</span><span className="tabular">{min ? Math.round((o.netContrib / min) * 100) : 0}%</span></div>
              <Progress value={min ? o.netContrib / min : 0} label="Meta mínima" />
              <p className="mt-1 text-xs text-muted">{o.netContrib >= min ? "Atingida ✓" : `Faltam ${formatMoney(min - o.netContrib)}`}</p>
            </div>
            <div>
              <div className="mb-1 flex justify-between"><span>Ideal {formatMoney(ideal)}</span><span className="tabular">{ideal ? Math.round((o.netContrib / ideal) * 100) : 0}%</span></div>
              <Progress value={ideal ? o.netContrib / ideal : 0} label="Meta ideal" tone="warn" />
              <p className="mt-1 text-xs text-muted">{o.netContrib >= ideal ? "Atingida ✓" : `Faltam ${formatMoney(ideal - o.netContrib)}`}</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted">Aportes {formatMoney(o.savings.deposits)} · resgates {formatMoney(o.savings.withdrawals)} · rendimento {formatMoney(o.savings.yields)} (não conta)</p>
        </Card>
        <Card>
          <CardTitle>Ajustar meta mensal</CardTitle>
          <MonthlyGoalForm min={min} ideal={ideal} paused={s.settings.goal_paused} />
          <p className="mt-2 text-xs text-muted">Se a renda do mês não comportar, pause ou reduza a meta: isso não penaliza o score.</p>
        </Card>
      </div>
      <Card>
        <CardTitle>Histórico (12 meses)</CardTitle>
        <Table caption="Aportes líquidos por mês">
          <thead><tr><th className={th}>Mês</th><th className={`${th} text-right`}>Aporte líquido</th><th className={th}>Mínima</th><th className={th}>Ideal</th></tr></thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.month}>
                <td className={td}>{formatMonth(h.month)}</td>
                <td className={`${td} text-right`}><Money cents={h.net} tone={h.net < 0 ? "neg" : undefined} /></td>
                <td className={td}>{h.hitMin ? <Badge tone="pos">Atingida</Badge> : <Badge>Não</Badge>}</td>
                <td className={td}>{h.hitIdeal ? <Badge tone="pos">Atingida</Badge> : <Badge>Não</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardTitle action={<GoalForms />}>Metas com prazo</CardTitle>
        {s.goals.length === 0 ? (
          <Empty title="Nenhuma meta adicional">Ex.: reserva de emergência, viagem, equipamento. Vincule aportes a ela na caixinha.</Empty>
        ) : (
          <ul className="flex flex-col gap-4">
            {s.goals.map((g) => {
              const progress = netContributions(s.transactions, ids, { from: "1900-01-01", to: "9999-12-31" }, g.id);
              const remaining = Math.max(0, g.target_cents - progress);
              const monthsLeft = g.deadline ? Math.max(1, Math.ceil((diffDays(g.deadline, s.today) + 1) / 30.4375)) : null;
              return (
                <li key={g.id} className={g.active ? "" : "opacity-60"}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium">{g.name}</p>
                    <p className="tabular text-sm">{formatMoney(progress)} de {formatMoney(g.target_cents)} ({Math.round((progress / g.target_cents) * 100)}%)</p>
                  </div>
                  <div className="mt-1"><Progress value={progress / g.target_cents} label={`Progresso de ${g.name}`} /></div>
                  <p className="mt-1 text-xs text-muted">
                    {remaining === 0 ? "Concluída ✓" : `Faltam ${formatMoney(remaining)}`}
                    {g.deadline && ` · prazo ${formatDate(g.deadline)}`}
                    {monthsLeft && remaining > 0 && ` · ~${formatMoney(Math.ceil(remaining / monthsLeft))}/mês`}
                  </p>
                  <GoalForms goal={g} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
