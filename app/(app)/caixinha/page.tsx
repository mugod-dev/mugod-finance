import type { Metadata } from "next";
import { LineSeries } from "@/components/charts";
import { Badge, Card, CardTitle, Empty, Money, PageHeader, Stat, Table, td, th } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { addMonths, formatDate, formatMonth, monthEnd, monthStart } from "@/lib/finance/dates";
import { accountBalance, isSavingsDeposit, isSavingsWithdrawal, savingsBreakdown } from "@/lib/finance/ledger";
import { projectSavings } from "@/lib/finance/planning";
import { formatMoney } from "@/lib/finance/money";
import { formOptions } from "@/lib/form-options";
import { SavingsPanel } from "./savings-panel";

export const metadata: Metadata = { title: "Caixinha" };

export default async function CaixinhaPage() {
  const s = await getSnapshot();
  const options = formOptions(s);
  const savings = s.accounts.filter((a) => a.kind === "savings");
  if (savings.length === 0) {
    return (
      <div>
        <PageHeader title="Caixinha" />
        <Empty title="Nenhuma caixinha cadastrada">Crie uma conta do tipo “Caixinha” em Contas.</Empty>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Caixinha" subtitle="Aporte e resgate são transferências. Rendimento efetivo é informado por você; projeções ficam separadas." />
      {savings.map((acc) => {
        const ids = new Set([acc.id]);
        const all = { from: acc.opening_date, to: s.today };
        const totals = savingsBreakdown(s.transactions, ids, all);
        const balance = s.balances.get(acc.id) ?? 0;
        const principal = acc.opening_balance_cents + totals.deposits - totals.withdrawals;
        const cfg = s.savingsConfig.find((c) => c.account_id === acc.id) ?? null;
        const months = Array.from({ length: 12 }, (_, i) => addMonths(monthStart(s.today), i - 11)).filter((m) => monthEnd(m) >= acc.opening_date);
        const evolution = months.map((m) => {
          const end = monthEnd(m) > s.today ? s.today : monthEnd(m);
          const b = savingsBreakdown(s.transactions, ids, { from: acc.opening_date, to: end });
          return { label: formatMonth(m), saldo: accountBalance(acc, s.transactions, end), principal: acc.opening_balance_cents + b.deposits - b.withdrawals };
        });
        const projection = cfg?.scenario_annual_rate_bps ? projectSavings(balance, cfg.scenario_annual_rate_bps, 12) : [];
        const moves = s.transactions.filter((t) => isSavingsDeposit(t, ids) || isSavingsWithdrawal(t, ids) || (t.kind === "yield" && t.account_id === acc.id)).slice(0, 30);
        return (
          <section key={acc.id} className="flex flex-col gap-4" aria-labelledby={`h-${acc.id}`}>
            <h2 id={`h-${acc.id}`} className="text-lg font-semibold">{acc.name}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Card><Stat label="Saldo" cents={balance} big /></Card>
              <Card><Stat label="Principal (inicial + aportes − resgates)" cents={principal} /></Card>
              <Card><Stat label="Rendimento efetivo acumulado" cents={totals.yields} tone="auto" /></Card>
              <Card>
                <p className="text-xs text-muted">Rentabilidade contratada</p>
                <p className="mt-1 text-lg font-semibold">{cfg?.cdi_percent ? `${String(cfg.cdi_percent).replace(".", ",")}% do CDI` : "Não informada"}</p>
                {cfg && !cfg.cdi_confirmed && <Badge tone="warn">A confirmar</Badge>}
                <p className="mt-1 text-xs text-muted">Percentual anual do CDI, não ao mês.</p>
              </Card>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardTitle>Evolução (12 meses)</CardTitle>
                <LineSeries data={evolution} series={[{ key: "saldo", name: "Saldo", color: "var(--pos)" }, { key: "principal", name: "Principal", color: "var(--info)", dashed: true }]} />
                <Table caption="Evolução mensal da caixinha">
                  <thead><tr><th className={th}>Mês</th><th className={`${th} text-right`}>Principal</th><th className={`${th} text-right`}>Saldo</th></tr></thead>
                  <tbody>{evolution.slice(-6).map((e) => (<tr key={e.label}><td className={td}>{e.label}</td><td className={`${td} text-right`}><Money cents={e.principal} /></td><td className={`${td} text-right`}><Money cents={e.saldo} /></td></tr>))}</tbody>
                </Table>
              </Card>
              <SavingsPanel options={options} accountId={acc.id} config={cfg} />
            </div>
            <Card>
              <CardTitle>Projeção (hipótese)</CardTitle>
              {projection.length === 0 ? (
                <p className="text-sm text-muted">Informe uma taxa anual de cenário nas condições da caixinha para ver uma simulação. O app não usa cotação de CDI.</p>
              ) : (
                <>
                  <p className="text-sm text-muted">
                    Hipótese: taxa de {(cfg!.scenario_annual_rate_bps! / 100).toLocaleString("pt-BR")}% ao ano, bruta (antes de IR), sem novos aportes, juros compostos mensais. Não é promessa de rendimento.
                  </p>
                  <p className="mt-2 text-sm">Em 12 meses: <strong className="tabular">{formatMoney(projection[11].balanceCents)}</strong> ({formatMoney(projection[11].balanceCents - balance)} de rendimento hipotético).</p>
                </>
              )}
            </Card>
            <Card>
              <CardTitle>Movimentações</CardTitle>
              {moves.length === 0 ? <Empty title="Nenhuma movimentação" /> : (
                <ul className="divide-y divide-line">
                  {moves.map((t) => {
                    const kind = t.kind === "yield" ? "Rendimento" : isSavingsDeposit(t, ids) ? "Aporte" : "Resgate";
                    const signed = kind === "Resgate" ? -t.amount_cents : t.amount_cents;
                    return (
                      <li key={t.id} className="flex justify-between gap-3 py-2.5 text-sm">
                        <span>{kind}<span className="text-xs text-muted"> · {formatDate(t.occurred_on)}</span></span>
                        <Money cents={signed} tone="auto" sign />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </section>
        );
      })}
    </div>
  );
}
