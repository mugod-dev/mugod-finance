import type { Metadata } from "next";
import { MonthlyBars } from "@/components/charts";
import { PeriodFilter } from "@/components/period-filter";
import { PrintButton } from "@/components/print-button";
import { Card, CardTitle, Money, PageHeader, Stat, Table, buttonClass, td, th } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { addMonths, formatDate, formatMonth, monthEnd, monthStart, periodRange, type PeriodKey } from "@/lib/finance/dates";
import { cashExpenses, competenceExpenses, incomeReceived, resultBySource, spendingByCategory, spendingByClassification } from "@/lib/finance/ledger";
import { cardCharges, computeOverview } from "@/lib/finance/overview";
import { sum } from "@/lib/finance/money";

export const metadata: Metadata = { title: "Relatórios" };

export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSnapshot();
  const o = computeOverview(s);
  const period = (sp.p as PeriodKey) || "month";
  const range = periodRange(period, s.today, { from: sp.from, to: sp.to });
  const charges = cardCharges(s);
  const income = incomeReceived(s.transactions, range);
  const cash = cashExpenses(s.transactions, range);
  const cardPayments = sum(s.transactions.filter((t) => t.kind === "card_payment" && t.status === "confirmed" && t.occurred_on >= range.from && t.occurred_on <= range.to).map((t) => t.amount_cents));
  const competence = competenceExpenses(s.transactions, charges, range);
  const byClass = spendingByClassification(s.transactions, s.installments, range);
  const byCategory = [...spendingByCategory(s.transactions, s.installments, range).entries()].sort((a, b) => b[1] - a[1]);
  const cat = new Map(s.categories.map((c) => [c.id, c.name]));
  const src = new Map(s.sources.map((c) => [c.id, c.name]));
  const bySource = resultBySource(s.transactions, s.installments, range).sort((a, b) => b.receivedCents - a.receivedCents);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthStart(s.today), i - 11)).map((m) => {
    const p = { from: m, to: monthEnd(m) };
    return { month: m, label: formatMonth(m), income: incomeReceived(s.transactions, p), expense: competenceExpenses(s.transactions, charges, p), cash: cashExpenses(s.transactions, p) };
  });
  const qs = new URLSearchParams({ from: range.from, to: range.to }).toString();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Relatórios"
        subtitle={`${formatDate(range.from)} a ${formatDate(range.to)}`}
        action={
          <>
            <a href={`/api/export/csv?${qs}`} className={buttonClass("secondary")}>Exportar CSV</a>
            <PrintButton />
          </>
        }
      />
      <Card className="no-print"><PeriodFilter period={period} from={range.from} to={range.to} /></Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Receitas recebidas" cents={income} /></Card>
        <Card><Stat label="Despesas por competência" cents={competence} hint="Parcelas do cartão no mês da fatura" /></Card>
        <Card><Stat label="Saídas de caixa" cents={cash + cardPayments} hint={`Despesas ${formatMoneyShort(cash)} + faturas pagas ${formatMoneyShort(cardPayments)}`} /></Card>
        <Card><Stat label="Resultado (competência)" cents={income - competence} tone="auto" /></Card>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Patrimônio líquido hoje" cents={o.worth} /></Card>
        <Card><Stat label="Ativos" cents={o.assets} /></Card>
        <Card><Stat label="Dívida em cartões" cents={o.debt} /></Card>
        <Card><Stat label="Gastos evitáveis no período" cents={byClass.non_essential + byClass.impulsive} hint={`Impulsivos ${formatMoneyShort(byClass.impulsive)}`} /></Card>
      </div>
      <Card>
        <CardTitle>Comparação mensal (12 meses)</CardTitle>
        <MonthlyBars data={months} />
        <Table caption="Receitas e despesas por mês">
          <thead><tr><th className={th}>Mês</th><th className={`${th} text-right`}>Receitas</th><th className={`${th} text-right`}>Despesas (competência)</th><th className={`${th} text-right`}>Despesas (caixa)</th><th className={`${th} text-right`}>Resultado</th></tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td className={td}>{m.label}</td>
                <td className={`${td} text-right`}><Money cents={m.income} /></td>
                <td className={`${td} text-right`}><Money cents={m.expense} /></td>
                <td className={`${td} text-right`}><Money cents={m.cash} /></td>
                <td className={`${td} text-right`}><Money cents={m.income - m.expense} tone="auto" /></td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-2 text-xs text-muted">Caixa: despesas pagas pela conta na data. Competência: despesas de conta + parcelas no mês da fatura + juros/tarifas − estornos. Pagamento de fatura não é despesa.</p>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>Por categoria</CardTitle>
          <Table caption="Gastos por categoria">
            <thead><tr><th className={th}>Categoria</th><th className={`${th} text-right`}>Gasto</th></tr></thead>
            <tbody>{byCategory.map(([id, v]) => (<tr key={id ?? "none"}><td className={td}>{id ? cat.get(id) : "Sem categoria"}</td><td className={`${td} text-right`}><Money cents={v} /></td></tr>))}</tbody>
          </Table>
        </Card>
        <Card>
          <CardTitle>Custos e resultado por fonte</CardTitle>
          <Table caption="Resultado por fonte de renda">
            <thead><tr><th className={th}>Fonte</th><th className={`${th} text-right`}>Receita</th><th className={`${th} text-right`}>Custos</th><th className={`${th} text-right`}>Resultado</th></tr></thead>
            <tbody>{bySource.map((r) => (<tr key={r.sourceId ?? "none"}><td className={td}>{r.sourceId ? src.get(r.sourceId) : "Sem fonte"}</td><td className={`${td} text-right`}><Money cents={r.receivedCents} /></td><td className={`${td} text-right`}><Money cents={r.costCents} /></td><td className={`${td} text-right`}><Money cents={r.resultCents} tone="auto" /></td></tr>))}</tbody>
          </Table>
        </Card>
      </div>
      <p className="text-xs text-muted">Para PDF, use “Imprimir” e escolha “Salvar como PDF”. Exportação XLSX ainda não está disponível.</p>
    </div>
  );
}

function formatMoneyShort(cents: number) {
  return `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
