import type { Metadata } from "next";
import { Badge, Card, CardTitle, Money, PageHeader, Progress, Stat } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { addMonths, formatMonth, formatMonthTitle, monthEnd, monthStart } from "@/lib/finance/dates";
import { spendingByCategory } from "@/lib/finance/ledger";
import { budgetStatus } from "@/lib/finance/planning";
import { computeOverview } from "@/lib/finance/overview";
import { formatMoney, sum } from "@/lib/finance/money";
import { CLASS_LABEL } from "@/lib/form-options";
import { BudgetRow, CopyBudgets } from "./budget-forms";

export const metadata: Metadata = { title: "Orçamento" };

export default async function OrcamentoPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const s = await getSnapshot();
  const o = computeOverview(s);
  const month = m && /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : monthStart(s.today);
  const period = { from: month, to: monthEnd(month) };
  const spent = spendingByCategory(s.transactions, s.installments, period);
  const budgets = new Map(s.budgets.filter((b) => b.competence === month).map((b) => [b.category_id, b]));
  const categories = s.categories.filter((c) => c.kind === "expense" && (c.active || budgets.has(c.id)));
  const rows = categories.map((c) => {
    const b = budgets.get(c.id);
    const value = spent.get(c.id) ?? 0;
    return { c, b, spent: value, level: b ? budgetStatus(b.limit_cents, value) : null };
  });
  const totalLimit = sum(rows.map((r) => r.b?.limit_cents ?? 0));
  const totalSpent = sum(rows.filter((r) => r.b).map((r) => r.spent));
  const professional = sum(rows.filter((r) => r.c.is_professional).map((r) => r.spent));
  const leisure = sum(rows.filter((r) => /lazer/i.test(r.c.name)).map((r) => r.spent));
  const ym = month.slice(0, 7);
  const prev = addMonths(month, -1).slice(0, 7);
  const next = addMonths(month, 1).slice(0, 7);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Orçamento"
        subtitle={<span>{formatMonthTitle(month)}</span>}
        action={
          <nav aria-label="Mês" className="flex gap-2">
            <a href={`?m=${prev}`} className="grid min-h-11 place-items-center rounded-xl border border-line px-3 text-sm">← {formatMonth(`${prev}-01`)}</a>
            <a href={`?m=${next}`} className="grid min-h-11 place-items-center rounded-xl border border-line px-3 text-sm">{formatMonth(`${next}-01`)} →</a>
          </nav>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Orçamento diário livre (hoje)" cents={o.free.dailyBudgetCents} hint={`Dinheiro livre ÷ ${o.free.daysRemaining} dias`} /></Card>
        <Card><Stat label="Gasto nas categorias orçadas" cents={totalSpent} hint={`de ${formatMoney(totalLimit)}`} /></Card>
        <Card><Stat label="Lazer no mês" cents={leisure} /></Card>
        <Card><Stat label="Gastos profissionais" cents={professional} /></Card>
      </div>
      <Card>
        <CardTitle action={<CopyBudgets from={prev} to={ym} />}>Limites por categoria</CardTitle>
        <p className="mb-3 text-xs text-muted">Gastos contam pela data (conta) ou pela data da compra (cartão). Alertas em 80% e 100%. Deixe vazio para remover o limite.</p>
        <ul className="divide-y divide-line">
          {rows.map(({ c, b, spent: value, level }) => (
            <li key={c.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{c.name}</p>
                  <p className="text-xs text-muted">{CLASS_LABEL[c.default_classification]}{c.is_professional ? " · profissional" : ""} · gasto <Money cents={value} /></p>
                </div>
                <div className="flex items-center gap-2">
                  {level === "exceeded" && <Badge tone="neg">Estourou</Badge>}
                  {level === "warning" && <Badge tone="warn">80%+</Badge>}
                  <BudgetRow categoryId={c.id} month={ym} limit={b?.limit_cents} label={c.name} />
                </div>
              </div>
              {b && (
                <div className="mt-2">
                  <Progress value={value / b.limit_cents} label={`Orçamento de ${c.name}`} tone={level === "exceeded" ? "neg" : level === "warning" ? "warn" : "pos"} />
                  <p className="mt-1 text-xs text-muted">{formatMoney(value)} de {formatMoney(b.limit_cents)} ({Math.round((value / b.limit_cents) * 100)}%) · {value > b.limit_cents ? `passou ${formatMoney(value - b.limit_cents)}` : `restam ${formatMoney(b.limit_cents - value)}`}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
