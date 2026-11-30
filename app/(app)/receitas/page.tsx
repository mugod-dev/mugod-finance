import type { Metadata } from "next";
import Link from "next/link";
import { SourcePie } from "@/components/charts";
import { OpenQuickAdd } from "@/components/nav";
import { PeriodFilter } from "@/components/period-filter";
import { Card, CardTitle, Empty, Money, PageHeader, Stat, Table, buttonClass, td, th } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { diffDays, formatDate, parts, periodRange, type PeriodKey } from "@/lib/finance/dates";
import { incomeReceived, resultBySource } from "@/lib/finance/ledger";
import { formatMoney, sum } from "@/lib/finance/money";

export const metadata: Metadata = { title: "Receitas" };

export default async function ReceitasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSnapshot();
  const period = (sp.p as PeriodKey) || "month";
  const range = periodRange(period, s.today, { from: sp.from, to: sp.to });
  const received = incomeReceived(s.transactions, range);
  const planned = sum(s.transactions.filter((t) => t.kind === "income" && t.status === "planned" && t.occurred_on >= range.from && t.occurred_on <= range.to).map((t) => t.amount_cents));
  const results = resultBySource(s.transactions, s.installments, range);
  const a = parts(range.from);
  const b = parts(range.to);
  const months = Math.max(1, (b.y - a.y) * 12 + (b.m - a.m) + 1);
  const source = new Map(s.sources.map((x) => [x.id, x]));
  const rows = results
    .map((r) => ({ ...r, source: r.sourceId ? source.get(r.sourceId) : undefined }))
    .sort((x, y) => y.receivedCents - x.receivedCents);
  const totalCost = sum(rows.map((r) => r.costCents));
  const history = s.transactions
    .filter((t) => t.kind === "income" && t.occurred_on >= range.from && t.occurred_on <= range.to)
    .slice(0, 50);
  const acc = new Map(s.accounts.map((x) => [x.id, x.name]));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Receitas"
        subtitle={`${formatDate(range.from)} a ${formatDate(range.to)} (${diffDays(range.to, range.from) + 1} dias)`}
        action={<OpenQuickAdd tab="income" className={buttonClass("primary")}>Recebi dinheiro</OpenQuickAdd>}
      />
      <Card><PeriodFilter period={period} from={range.from} to={range.to} /></Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Recebido" cents={received} /></Card>
        <Card><Stat label="Previsto (não entra no saldo)" cents={planned} /></Card>
        <Card><Stat label="Custos atribuídos" cents={totalCost} /></Card>
        <Card><Stat label="Resultado líquido" cents={received - totalCost} tone="auto" hint="Receitas recebidas − custos atribuídos" /></Card>
      </div>
      <Card>
        <CardTitle>Por fonte</CardTitle>
        {rows.length === 0 ? (
          <Empty title="Sem receitas neste período" />
        ) : (
          <div className="grid gap-4 md:grid-cols-[220px_1fr]">
            <SourcePie data={rows.filter((r) => r.receivedCents > 0).map((r) => ({ name: r.source?.name ?? "Sem fonte", value: r.receivedCents, color: r.source?.color ?? "#A1A7B3" }))} />
            <Table caption="Receitas e resultado por fonte">
              <thead>
                <tr>
                  <th className={th}>Fonte</th>
                  <th className={`${th} text-right`}>Recebido</th>
                  <th className={`${th} text-right`}>Part.</th>
                  <th className={`${th} text-right`}>Média/mês</th>
                  <th className={`${th} text-right`}>Custos</th>
                  <th className={`${th} text-right`}>Resultado</th>
                  <th className={`${th} text-right`}>Meta/mês</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sourceId ?? "none"}>
                    <td className={td}>
                      <span className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full" style={{ background: r.source?.color ?? "var(--muted)" }} aria-hidden />
                        {r.source?.name ?? "Sem fonte"}
                      </span>
                    </td>
                    <td className={`${td} text-right`}><Money cents={r.receivedCents} /></td>
                    <td className={`${td} tabular text-right`}>{received > 0 ? Math.round((r.receivedCents / received) * 100) : 0}%</td>
                    <td className={`${td} text-right`}><Money cents={Math.floor(r.receivedCents / months)} /></td>
                    <td className={`${td} text-right`}><Money cents={r.costCents} /></td>
                    <td className={`${td} text-right`}><Money cents={r.resultCents} tone="auto" /></td>
                    <td className={`${td} text-right text-muted`}>
                      {r.source?.monthly_target_cents ? `${formatMoney(r.source.monthly_target_cents)} (${Math.round((r.receivedCents / months / r.source.monthly_target_cents) * 100)}%)` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">
          Receita não é lucro. Custos atribuídos são despesas marcadas como “custo profissional” da fonte (contas por data, cartão por competência). Edite fontes e metas em{" "}
          <Link href="/configuracoes#fontes" className="text-info underline">Configurações</Link>.
        </p>
      </Card>
      <Card>
        <CardTitle>Histórico</CardTitle>
        {history.length === 0 ? (
          <Empty title="Nenhuma receita" />
        ) : (
          <ul className="divide-y divide-line">
            {history.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <p>{t.description || source.get(t.source_id ?? "")?.name || "Receita"}</p>
                  <p className="text-xs text-muted">
                    {formatDate(t.occurred_on)} · {acc.get(t.account_id)} {t.status === "planned" && "· prevista"}
                  </p>
                </div>
                <Money cents={t.amount_cents} tone={t.status === "planned" ? "muted" : "pos"} sign={t.status !== "planned"} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
