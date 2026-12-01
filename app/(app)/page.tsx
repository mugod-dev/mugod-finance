import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  Landmark,
  ListChecks,
  Pencil,
  PieChart,
  PiggyBank,
  Plus,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { AlertList } from "@/components/alerts";
import { MonthlyBars } from "@/components/charts";
import { InlineEdit } from "@/components/inline-edit";
import { OpenQuickAdd } from "@/components/nav";
import { Kpi, Section } from "@/components/section";
import { TxEditor } from "@/components/tx-editor";
import { Badge, Empty, Money, Progress, cn } from "@/components/ui";
import { PayInvoiceForm, PurchaseActions } from "./cartoes/card-forms";
import { getSnapshot } from "@/lib/data";
import { addMonths, formatDate, formatMonth, formatMonthTitle, monthEnd } from "@/lib/finance/dates";
import { invoiceOutstanding, invoiceTotal } from "@/lib/finance/cards";
import { centsToInput, formatMoney, sum } from "@/lib/finance/money";
import { cardCharges, computeOverview } from "@/lib/finance/overview";
import { competenceExpenses, incomeReceived } from "@/lib/finance/ledger";
import { CLASS_LABEL, KIND_LABEL, formOptions } from "@/lib/form-options";
import { cardLabel } from "@/lib/labels";

const CLASS_OPTIONS = Object.entries(CLASS_LABEL).map(([value, label]) => ({ value, label }));
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f } = await searchParams;
  const filter = f === "receitas" || f === "gastos" ? f : "todos";
  const s = await getSnapshot();
  const o = computeOverview(s);
  const options = formOptions(s);
  const month = o.month;
  const ym = month.from.slice(0, 7);

  const accountOptions = options.accounts.map((a) => ({ value: a.id, label: a.name }));
  const categoryOptions = [{ value: "", label: "Sem categoria" }, ...options.categories.map((c) => ({ value: c.id, label: c.name }))];
  const sourceOptions = [{ value: "", label: "Sem fonte" }, ...options.sources.map((x) => ({ value: x.id, label: x.name }))];
  const accName = new Map(s.accounts.map((a) => [a.id, a.name]));
  const catName = new Map(s.categories.map((c) => [c.id, c.name]));
  const srcName = new Map(s.sources.map((c) => [c.id, c.name]));
  const cardName = new Map(s.cards.map((c) => [c.id, c.name]));
  const savingsAcc = s.accounts.filter((a) => a.kind === "savings");
  const min = s.settings.goal_min_cents;
  const ideal = s.settings.goal_ideal_cents;

  // Lançamentos do mês: contas + compras no cartão
  const monthTx = s.transactions.filter((t) => t.occurred_on >= month.from && t.occurred_on <= month.to);
  const monthPurchases = s.purchases.filter((p) => p.purchased_on >= month.from && p.purchased_on <= month.to);
  type Row = { key: string; date: string; kind: "tx" | "purchase"; isIncome: boolean };
  const rows: (Row & { tx?: (typeof monthTx)[number]; purchase?: (typeof monthPurchases)[number] })[] = [
    ...monthTx.map((t) => ({ key: t.id, date: t.occurred_on, kind: "tx" as const, isIncome: t.kind === "income", tx: t })),
    ...monthPurchases.map((p) => ({ key: p.id, date: p.purchased_on, kind: "purchase" as const, isIncome: false, purchase: p })),
  ]
    .filter((r) => (filter === "receitas" ? r.isIncome : filter === "gastos" ? r.kind === "purchase" || r.tx?.kind === "expense" : true))
    .sort((a, b) => b.date.localeCompare(a.date));

  // Receitas por fonte
  const sourceRows = s.sources
    .filter((x) => x.active || (o.incomeBySource.get(x.id) ?? 0) > 0)
    .map((x) => ({ source: x, received: o.incomeBySource.get(x.id) ?? 0 }))
    .sort((a, b) => b.received - a.received);
  const noSource = o.incomeBySource.get(null) ?? 0;

  // Para onde foi o dinheiro
  const categorySpend = [...o.spentByCategory.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...categorySpend.map(([, v]) => v));
  const totalSpent = sum(categorySpend.map(([, v]) => v));

  // Orçamento
  const budgetByCat = new Map(o.monthBudgets.map((b) => [b.category_id, b]));
  const budgetRows = options.categories.map((c) => ({ c, b: budgetByCat.get(c.id), spent: o.spentByCategory.get(c.id) ?? 0 }));

  // 6 meses
  const charges = cardCharges(s);
  const history = Array.from({ length: 6 }, (_, i) => addMonths(month.from, i - 5)).map((m) => {
    const p = { from: m, to: monthEnd(m) };
    return { label: formatMonth(m), income: incomeReceived(s.transactions, p), expense: competenceExpenses(s.transactions, charges, p) };
  });

  const tab = (key: string, label: string) => (
    <Link
      href={key === "todos" ? "/" : `/?f=${key}`}
      scroll={false}
      aria-current={filter === key ? "page" : undefined}
      className={cn("rounded-lg px-3 py-1.5 text-sm", filter === key ? "bg-surface-2 font-semibold text-fg" : "text-muted hover:text-fg")}
    >
      {label}
    </Link>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{formatMonthTitle(o.today)} · hoje {formatDate(o.today)}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Painel</h1>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <OpenQuickAdd tab="income" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-pos px-3 text-sm font-semibold text-on-accent">
            <ArrowDownLeft className="size-4" aria-hidden /> Receita
          </OpenQuickAdd>
          <OpenQuickAdd tab="expense" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold">
            <ArrowUpRight className="size-4" aria-hidden /> Gasto
          </OpenQuickAdd>
          <OpenQuickAdd tab="transfer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm">
            <ArrowLeftRight className="size-4" aria-hidden /> Transferir
          </OpenQuickAdd>
          <OpenQuickAdd tab="savings" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm">
            <PiggyBank className="size-4" aria-hidden /> Caixinha
          </OpenQuickAdd>
        </div>
      </header>

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <div className="col-span-2 md:col-span-3 xl:col-span-2">
          <Kpi
            highlight
            label={`Dinheiro livre até ${ddmm(o.free.horizonEnd)}`}
            value={formatMoney(o.free.freeMoneyCents)}
            tone={o.free.freeMoneyCents < 0 ? "neg" : undefined}
            hint={
              o.free.freeMoneyCents < 0
                ? `Déficit de ${formatMoney(-o.free.freeMoneyCents)}`
                : `${formatMoney(o.free.dailyBudgetCents)} por dia · ${o.free.daysRemaining} dia${o.free.daysRemaining > 1 ? "s" : ""}`
            }
          />
        </div>
        <Kpi label="Saldo nas contas" value={formatMoney(o.liquid)} hint="sem caixinha e cartão" />
        <Kpi label="Recebido no mês" value={formatMoney(o.incomeMonth)} tone="pos" />
        <Kpi label="Gastos do mês" value={formatMoney(o.expensesCompetence)} hint={`saiu do caixa ${formatMoney(o.expensesCash)}`} />
        <Kpi label="Patrimônio" value={formatMoney(o.worth)} hint={`dívida cartões ${formatMoney(o.debt)}`} />
      </div>

      <details className="rounded-2xl border border-line bg-surface px-4 py-2 text-sm">
        <summary className="min-h-10 cursor-pointer content-center text-muted">Como o dinheiro livre é calculado</summary>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 pb-2">
          <dt className="text-muted">Saldo nas contas</dt><dd className="tabular text-right">{formatMoney(o.liquid)}</dd>
          <dt className="text-muted">− Contas a pagar até {formatDate(o.free.horizonEnd)}</dt><dd className="tabular text-right">{formatMoney(o.free.obligationsCents)}</dd>
          <dt className="text-muted">− Essenciais ainda não lançados</dt><dd className="tabular text-right">{formatMoney(o.free.essentialProvisionCents)}</dd>
          <dt className="text-muted">− Meta mínima que falta</dt><dd className="tabular text-right">{formatMoney(o.free.pendingGoalCents)}</dd>
          <dt className="font-semibold">= Dinheiro livre</dt><dd className="tabular text-right font-semibold">{formatMoney(o.free.freeMoneyCents)}</dd>
        </dl>
      </details>

      <AlertList alerts={o.alerts.slice(0, 4)} className="grid gap-2 md:grid-cols-2" />

      {/* Contas e cartões */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Contas" icon={Landmark} action={<Link href="/contas" className="text-info">Gerenciar</Link>}>
          <p className="mb-2 text-xs text-muted">Clique no saldo para corrigir: a diferença vira um ajuste registrado.</p>
          <ul className="divide-y divide-line/70">
            {s.accounts.filter((a) => a.active).map((a) => {
              const bal = s.balances.get(a.id) ?? 0;
              return (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <InlineEdit entity="accounts" id={a.id} field="name" value={a.name} display={<span className="font-medium">{a.name}</span>} label={`nome da conta ${a.name}`} />
                    <p className="text-xs text-muted">{a.kind === "savings" ? "Caixinha" : a.kind === "cash" ? "Dinheiro" : a.kind === "investment" ? "Investimento" : "Conta corrente"}</p>
                  </div>
                  <InlineEdit
                    entity="account_balance"
                    id={a.id}
                    field="real_balance"
                    type="money"
                    prefix="R$"
                    align="right"
                    value={centsToInput(bal)}
                    display={<Money cents={bal} tone={bal < 0 ? "neg" : undefined} className="text-base font-semibold" />}
                    label={`saldo de ${a.name}`}
                    className="w-40"
                  />
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-sm">
            <span className="text-muted">Total (com caixinha)</span>
            <Money cents={o.assets} className="font-semibold" />
          </div>
        </Section>

        <Section title="Cartões" icon={CreditCard} action={<Link href="/cartoes" className="text-info">Faturas</Link>}>
          {o.cards.length === 0 ? (
            <Empty title="Nenhum cartão" />
          ) : (
            <ul className="flex flex-col gap-3">
              {o.cards.map(({ card, position, current, closedUnpaid, openCompetence }) => {
                const toPay = closedUnpaid[0] ?? (current && invoiceOutstanding(current) > 0 ? current : null);
                const used = card.limit_cents > 0 ? position.debtCents / card.limit_cents : 0;
                return (
                  <li key={card.id} className="rounded-xl border border-line/70 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <InlineEdit entity="cards" id={card.id} field="name" value={card.name} display={<span className="font-semibold">{cardLabel(card.name)}</span>} label={`nome do cartão ${card.name}`} />
                        <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted">
                          fecha dia
                          <InlineEdit entity="cards" id={card.id} field="closing_day" type="number" value={String(card.closing_day)} display={<strong className="text-fg">{card.closing_day}</strong>} label={`dia de fechamento do ${card.name}`} className="w-14" />
                          · vence dia
                          <InlineEdit entity="cards" id={card.id} field="due_day" type="number" value={String(card.due_day)} display={<strong className="text-fg">{card.due_day}</strong>} label={`dia de vencimento do ${card.name}`} className="w-14" />
                        </p>
                      </div>
                      {toPay && (
                        <PayInvoiceForm
                          invoiceId={toPay.invoice_id}
                          outstanding={invoiceOutstanding(toPay)}
                          accounts={options.accounts.filter((a) => a.kind === "checking" || a.kind === "cash")}
                          today={s.today}
                          label={`fatura ${formatMonth(toPay.competence)}`}
                        />
                      )}
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted">Fatura atual (total)</dt>
                        <dd className="font-semibold">
                          <InlineEdit
                            entity="invoice_total"
                            id={card.id}
                            field="total_cents"
                            type="money"
                            prefix="R$"
                            extra={{ competence: openCompetence }}
                            value={centsToInput(current ? invoiceTotal(current) : 0)}
                            display={<Money cents={current ? invoiceTotal(current) : 0} />}
                            label={`total da fatura atual do ${card.name}`}
                            className="w-32"
                          />
                        </dd>
                        {current && current.paid_cents > 0 && <dd className="text-xs text-muted">em aberto {formatMoney(invoiceOutstanding(current))}</dd>}
                      </div>
                      <div>
                        <dt className="text-xs text-muted">{closedUnpaid.length ? "Fechada a pagar" : "Dívida total"}</dt>
                        <dd className={closedUnpaid.length ? "font-semibold text-warn" : ""}>
                          <Money cents={closedUnpaid.length ? sum(closedUnpaid.map(invoiceOutstanding)) : position.debtCents} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Limite</dt>
                        <dd>
                          <InlineEdit entity="cards" id={card.id} field="limit_cents" type="money" prefix="R$" value={centsToInput(card.limit_cents)} display={<Money cents={card.limit_cents} />} label={`limite do ${card.name}`} className="w-32" />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Disponível</dt>
                        <dd><Money cents={position.availableLimitCents} tone={position.availableLimitCents < 0 ? "neg" : undefined} /></dd>
                      </div>
                    </dl>
                    <div className="mt-2">
                      <Progress value={used} label={`Uso do limite do ${card.name}`} tone={used > 0.8 ? "warn" : "pos"} />
                      <p className="mt-1 text-xs text-muted">{Math.round(used * 100)}% do limite em uso (inclui parcelas futuras)</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      {/* Metas, receitas e categorias */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Metas e caixinha" icon={Target} action={<Link href="/metas" className="text-info">Detalhes</Link>}>
          <p className="text-xs text-muted">Aportes − resgates no mês</p>
          <p className="tabular text-2xl font-semibold">{formatMoney(o.netContrib)}</p>
          <div className="mt-3 flex flex-col gap-3 text-sm">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">Mínima <InlineEdit entity="settings" field="goal_min_cents" type="money" prefix="R$" value={centsToInput(min)} display={<strong>{formatMoney(min)}</strong>} label="meta mínima mensal" className="w-32" /></span>
                <span className="tabular text-muted">{pct(o.netContrib, min)}%</span>
              </div>
              <Progress value={min ? o.netContrib / min : 0} label="Progresso da meta mínima" />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">Ideal <InlineEdit entity="settings" field="goal_ideal_cents" type="money" prefix="R$" value={centsToInput(ideal)} display={<strong>{formatMoney(ideal)}</strong>} label="meta ideal mensal" className="w-32" /></span>
                <span className="tabular text-muted">{pct(o.netContrib, ideal)}%</span>
              </div>
              <Progress value={ideal ? o.netContrib / ideal : 0} label="Progresso da meta ideal" tone="warn" />
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 border-t border-line pt-3 text-sm">
            {savingsAcc.map((a) => {
              const cfg = s.savingsConfig.find((c) => c.account_id === a.id);
              return (
                <div key={a.id} className="contents">
                  <dt className="text-muted">{a.name}</dt>
                  <dd className="text-right font-semibold"><Money cents={s.balances.get(a.id) ?? 0} /></dd>
                  <dt className="text-muted">% do CDI {cfg && !cfg.cdi_confirmed && <Badge tone="warn">a confirmar</Badge>}</dt>
                  <dd className="text-right">
                    <InlineEdit entity="savings_config" id={a.id} field="cdi_percent" align="right" value={cfg?.cdi_percent != null ? String(cfg.cdi_percent).replace(".", ",") : ""} display={cfg?.cdi_percent ? `${String(cfg.cdi_percent).replace(".", ",")}%` : "informar"} label={`percentual do CDI de ${a.name}`} className="w-24" />
                  </dd>
                </div>
              );
            })}
            <dt className="text-muted">Rendimento no mês</dt>
            <dd className="text-right"><Money cents={o.savings.yields} /></dd>
            <dt className="text-muted">Essenciais do mês (provisão)</dt>
            <dd className="text-right">
              <InlineEdit entity="settings" field="essential_provision_cents" type="money" prefix="R$" align="right" value={centsToInput(s.settings.essential_provision_cents)} display={formatMoney(s.settings.essential_provision_cents)} label="provisão de essenciais do mês" className="w-32" />
            </dd>
            <dt className="text-muted">Sugestão de aporte por recebimento</dt>
            <dd className="text-right">
              <InlineEdit entity="settings" field="contribution_bps" type="number" align="right" value={String(s.settings.contribution_bps / 100)} display={`${(s.settings.contribution_bps / 100).toLocaleString("pt-BR")}%`} label="percentual de sugestão de aporte" className="w-20" />
            </dd>
          </dl>
        </Section>

        <Section title="Receitas por fonte" icon={TrendingUp} action={<Link href="/receitas" className="text-info">Detalhes</Link>}>
          <p className="mb-2 text-xs text-muted">Clique na meta para definir quanto quer receber de cada fonte por mês.</p>
          <ul className="flex flex-col gap-2.5">
            {sourceRows.map(({ source, received }) => (
              <li key={source.id}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: source.color }} aria-hidden />
                    <span className="truncate">{source.name}</span>
                  </span>
                  <Money cents={received} className="font-medium" />
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-surface-2" aria-hidden>
                    <div className="h-full rounded-full" style={{ width: `${source.monthly_target_cents ? Math.min(100, pct(received, source.monthly_target_cents)) : o.incomeMonth ? pct(received, o.incomeMonth) : 0}%`, background: source.color }} />
                  </div>
                  <span className="text-xs text-muted">meta</span>
                  <InlineEdit
                    entity="income_sources"
                    id={source.id}
                    field="monthly_target_cents"
                    type="money"
                    prefix="R$"
                    align="right"
                    value={source.monthly_target_cents ? centsToInput(source.monthly_target_cents) : ""}
                    display={<span className="text-xs">{source.monthly_target_cents ? formatMoney(source.monthly_target_cents) : "—"}</span>}
                    label={`meta mensal de ${source.name}`}
                    className="w-28"
                  />
                </div>
              </li>
            ))}
            {noSource > 0 && (
              <li className="flex justify-between text-sm text-muted"><span>Sem fonte</span><Money cents={noSource} /></li>
            )}
          </ul>
          <div className="mt-3 flex justify-between border-t border-line pt-2 text-sm">
            <span className="text-muted">Total recebido</span>
            <Money cents={o.incomeMonth} className="font-semibold" />
          </div>
        </Section>

        <Section title="Para onde foi o dinheiro" icon={PieChart}>
          {categorySpend.length === 0 ? (
            <Empty title="Nenhum gasto neste mês" />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {categorySpend.slice(0, 7).map(([id, v]) => (
                <li key={id ?? "none"}>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{id ? catName.get(id) : "Sem categoria"}</span>
                    <span className="tabular shrink-0">{formatMoney(v)} <span className="text-xs text-muted">{pct(v, totalSpent)}%</span></span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-2" aria-hidden>
                    <div className="h-full rounded-full bg-info" style={{ width: `${(v / maxCat) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center text-xs">
            <div><dt className="text-muted">Essencial</dt><dd className="tabular text-sm font-medium">{formatMoney(o.byClass.essential)}</dd></div>
            <div><dt className="text-muted">Não essencial</dt><dd className="tabular text-sm font-medium">{formatMoney(o.byClass.non_essential)}</dd></div>
            <div><dt className="text-muted">Impulsivo</dt><dd className="tabular text-sm font-medium text-warn">{formatMoney(o.byClass.impulsive)}</dd></div>
          </dl>
        </Section>
      </div>

      {/* Lançamentos do mês */}
      <Section
        title={`Lançamentos de ${formatMonth(month.from)}`}
        icon={ListChecks}
        action={
          <div className="flex items-center gap-1">
            <nav aria-label="Filtro" className="flex gap-1">{tab("todos", "Todos")}{tab("receitas", "Receitas")}{tab("gastos", "Gastos")}</nav>
            <OpenQuickAdd tab="expense" className="ml-1 grid size-9 place-items-center rounded-lg bg-pos text-on-accent">
              <Plus className="size-4" aria-label="Adicionar lançamento" />
            </OpenQuickAdd>
          </div>
        }
      >
        {rows.length === 0 ? (
          <Empty title="Nada lançado neste filtro">Use os botões Receita ou Gasto no topo.</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[760px] text-sm">
              <caption className="sr-only">Lançamentos do mês, editáveis</caption>
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="w-24 pb-2 font-medium">Data</th>
                  <th className="pb-2 font-medium">Descrição</th>
                  <th className="w-40 pb-2 font-medium">Categoria / fonte</th>
                  <th className="w-36 pb-2 font-medium">Tipo</th>
                  <th className="w-36 pb-2 font-medium">Conta / cartão</th>
                  <th className="w-36 pb-2 text-right font-medium">Valor</th>
                  <th className="w-12 pb-2"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {rows.map((r) => {
                  if (r.tx) {
                    const t = r.tx;
                    const editableMoney = t.kind !== "card_payment";
                    const signed = t.kind === "income" || t.kind === "refund" || t.kind === "yield" ? t.amount_cents : t.kind === "adjustment" ? (t.direction ?? 1) * t.amount_cents : t.kind === "transfer" ? 0 : -t.amount_cents;
                    return (
                      <tr key={r.key} className={t.status === "planned" ? "opacity-70" : ""}>
                        <td className="py-1.5 pr-2">
                          {editableMoney ? (
                            <InlineEdit entity="transactions" id={t.id} field="occurred_on" type="date" value={t.occurred_on} display={ddmm(t.occurred_on)} label="data do lançamento" />
                          ) : (
                            ddmm(t.occurred_on)
                          )}
                        </td>
                        <td className="py-1.5 pr-2">
                          <InlineEdit entity="transactions" id={t.id} field="description" value={t.description ?? ""} display={t.description || <span className="text-muted">sem descrição</span>} label="descrição" className="max-w-full" />
                        </td>
                        <td className="py-1.5 pr-2">
                          {t.kind === "expense" ? (
                            <InlineEdit entity="transactions" id={t.id} field="category_id" type="select" options={categoryOptions} value={t.category_id ?? ""} display={t.category_id ? catName.get(t.category_id) : <span className="text-muted">—</span>} label="categoria" />
                          ) : t.kind === "income" ? (
                            <InlineEdit entity="transactions" id={t.id} field="source_id" type="select" options={sourceOptions} value={t.source_id ?? ""} display={t.source_id ? srcName.get(t.source_id) : <span className="text-muted">sem fonte</span>} label="fonte" />
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="py-1.5 pr-2">
                          {t.kind === "expense" ? (
                            <InlineEdit entity="transactions" id={t.id} field="classification" type="select" options={CLASS_OPTIONS} value={t.classification ?? "non_essential"} display={CLASS_LABEL[t.classification ?? "non_essential"]} label="classificação" />
                          ) : (
                            <span>{KIND_LABEL[t.kind]}</span>
                          )}
                          {t.status === "planned" && <Badge tone="warn">previsto</Badge>}
                        </td>
                        <td className="py-1.5 pr-2">
                          {t.kind === "income" || t.kind === "expense" ? (
                            <InlineEdit entity="transactions" id={t.id} field="account_id" type="select" options={accountOptions} value={t.account_id} display={accName.get(t.account_id)} label="conta" />
                          ) : (
                            <span className="text-muted">{accName.get(t.account_id)}{t.to_account_id ? ` → ${accName.get(t.to_account_id)}` : ""}</span>
                          )}
                        </td>
                        <td className="py-1.5 text-right">
                          {editableMoney ? (
                            <InlineEdit
                              entity="transactions"
                              id={t.id}
                              field="amount_cents"
                              type="money"
                              prefix="R$"
                              align="right"
                              value={centsToInput(t.amount_cents)}
                              display={t.kind === "transfer" ? <Money cents={t.amount_cents} tone="muted" /> : <Money cents={signed} tone="auto" sign className="font-medium" />}
                              label="valor"
                              className="w-full"
                            />
                          ) : (
                            <Money cents={-t.amount_cents} className="font-medium" />
                          )}
                        </td>
                        <td className="py-1.5 text-right"><TxEditor tx={t} options={options} /></td>
                      </tr>
                    );
                  }
                  const p = r.purchase!;
                  return (
                    <tr key={r.key}>
                      <td className="py-1.5 pr-2">{ddmm(p.purchased_on)}</td>
                      <td className="py-1.5 pr-2">
                        <InlineEdit entity="card_purchases" id={p.id} field="description" value={p.description ?? ""} display={p.description || <span className="text-muted">sem descrição</span>} label="descrição da compra" />
                      </td>
                      <td className="py-1.5 pr-2">
                        <InlineEdit entity="card_purchases" id={p.id} field="category_id" type="select" options={categoryOptions} value={p.category_id ?? ""} display={p.category_id ? catName.get(p.category_id) : <span className="text-muted">—</span>} label="categoria da compra" />
                      </td>
                      <td className="py-1.5 pr-2">
                        <InlineEdit entity="card_purchases" id={p.id} field="classification" type="select" options={CLASS_OPTIONS} value={p.classification} display={CLASS_LABEL[p.classification]} label="classificação da compra" />
                      </td>
                      <td className="py-1.5 pr-2 text-muted">{cardLabel(cardName.get(p.card_id) ?? "")}{p.installments_count > 1 ? ` · ${p.installments_count}x` : ""}</td>
                      <td className="py-1.5 text-right" title="Para mudar valor ou parcelas, use o lápis ao lado.">
                        <Money cents={-p.total_cents} className="font-medium" />
                      </td>
                      <td className="py-1.5 text-right">
                        <PurchaseActions
                          purchase={p}
                          cardId={p.card_id}
                          installments={s.installments.filter((x) => x.purchase_id === p.id).sort((a, b) => a.idx - b.idx).map((x) => ({ id: x.id!, idx: x.idx, competence: x.competence }))}
                          trigger={
                            <button type="button" className="inline-grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2" aria-label={`Editar compra ${p.description ?? ""}`}>
                              <Pencil className="size-4" aria-hidden />
                            </button>
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">Clique em qualquer campo para editar. Enter salva, Esc cancela. Saldos, metas e gráficos se recalculam na hora.</p>
      </Section>

      {/* Orçamento e próximas contas */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={`Orçamento de ${formatMonth(month.from)}`} icon={Wallet} action={<Link href="/orcamento" className="text-info">Mês a mês</Link>}>
          <p className="mb-2 text-xs text-muted">Clique em “definir” para pôr um limite. Alerta em 80% e 100%.</p>
          <ul className="flex flex-col gap-2.5">
            {budgetRows.map(({ c, b, spent }) => (
              <li key={c.id}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{c.name}</span>
                  <span className="flex items-center gap-1">
                    <span className="tabular">{formatMoney(spent)}</span>
                    <span className="text-muted">/</span>
                    <InlineEdit
                      entity="budgets"
                      id={c.id}
                      field="limit_cents"
                      type="money"
                      prefix="R$"
                      align="right"
                      extra={{ competence: ym }}
                      value={b ? centsToInput(b.limit_cents) : ""}
                      display={b ? formatMoney(b.limit_cents) : <span className="text-muted">definir</span>}
                      label={`limite de ${c.name}`}
                      className="w-32"
                    />
                  </span>
                </div>
                {b && <div className="mt-1"><Progress value={spent / b.limit_cents} label={`Orçamento de ${c.name}`} tone={b.level === "exceeded" ? "neg" : b.level === "warning" ? "warn" : "pos"} /></div>}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Próximas contas" icon={CalendarClock} action={<Link href="/calendario" className="text-info">Calendário</Link>}>
          {o.obligations.length === 0 ? (
            <Empty title="Nada a pagar até o fim do mês" />
          ) : (
            <ul className="divide-y divide-line/70">
              {o.obligations.slice(0, 10).map((ob) => (
                <li key={`${ob.kind}-${ob.ref}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div>
                    <p>{ob.label}</p>
                    <p className="text-xs text-muted">{ob.due_on < o.today ? <span className="text-neg">venceu {formatDate(ob.due_on)}</span> : `vence ${formatDate(ob.due_on)}`}{ob.kind === "planned" ? " · previsto" : ""}</p>
                  </div>
                  <Money cents={ob.amount_cents} className="font-medium" />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-sm">
            <span className="text-muted">Total até {formatDate(o.free.horizonEnd)}</span>
            <Money cents={o.free.obligationsCents} className="font-semibold" />
          </div>
        </Section>
      </div>

      <Section title="Receitas x gastos (6 meses)" icon={TrendingUp} action={<Link href="/relatorios" className="text-info">Relatórios</Link>}>
        <MonthlyBars data={history} />
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[480px] text-sm">
            <caption className="sr-only">Receitas e gastos por mês</caption>
            <thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium">Mês</th><th className="pb-1 text-right font-medium">Receitas</th><th className="pb-1 text-right font-medium">Gastos</th><th className="pb-1 text-right font-medium">Resultado</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.label} className="border-t border-line/60">
                  <td className="py-1.5">{h.label}</td>
                  <td className="py-1.5 text-right"><Money cents={h.income} /></td>
                  <td className="py-1.5 text-right"><Money cents={h.expense} /></td>
                  <td className="py-1.5 text-right"><Money cents={h.income - h.expense} tone="auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

