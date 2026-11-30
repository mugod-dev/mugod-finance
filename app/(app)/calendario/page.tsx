import type { Metadata } from "next";
import { Badge, Card, CardTitle, Empty, Money, PageHeader } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { addMonths, formatDate, formatMonth, formatMonthTitle, monthEnd, monthStart } from "@/lib/finance/dates";
import { invoiceOutstanding } from "@/lib/finance/cards";
import { formatMoney } from "@/lib/finance/money";
import { formOptions } from "@/lib/form-options";
import { OccurrenceActions, RuleForm } from "./calendar-forms";

export const metadata: Metadata = { title: "Calendário" };

type Event = { date: string; key: string; title: string; detail?: string; cents: number; tone: "pos" | "neg" | "warn" | "info" | "muted"; badge: string; action?: React.ReactNode };

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const s = await getSnapshot();
  const options = formOptions(s);
  const month = m && /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : monthStart(s.today);
  const from = month;
  const to = monthEnd(month);
  const ruleById = new Map(s.rules.map((r) => [r.id, r]));
  const inMonth = (d: string) => d >= from && d <= to;
  const events: Event[] = [];

  for (const inv of s.invoices) {
    const out = invoiceOutstanding(inv);
    if (inMonth(inv.due_date) && (out > 0 || inv.paid_cents > 0)) {
      events.push({ date: inv.due_date, key: `due-${inv.invoice_id}`, title: `Vencimento fatura ${inv.card_name}`, detail: out > 0 ? `Em aberto ${formatMoney(out)}` : "Paga", cents: out > 0 ? -out : 0, tone: out > 0 ? (inv.due_date < s.today ? "neg" : "warn") : "pos", badge: out > 0 ? (inv.due_date < s.today ? "Vencida" : "Fatura") : "Paga" });
    }
    if (inMonth(inv.closing_date)) {
      events.push({ date: inv.closing_date, key: `close-${inv.invoice_id}`, title: `Fechamento fatura ${inv.card_name}`, cents: 0, tone: "muted", badge: "Fechamento" });
    }
  }
  for (const t of s.transactions) {
    if (!inMonth(t.occurred_on) || t.occurrence_id) continue;
    if (t.kind === "income") events.push({ date: t.occurred_on, key: t.id, title: t.description || "Receita", cents: t.amount_cents, tone: t.status === "planned" ? "info" : "pos", badge: t.status === "planned" ? "Receita prevista" : "Recebida" });
    if (t.kind === "expense" && t.status === "planned") events.push({ date: t.occurred_on, key: t.id, title: t.description || "Despesa prevista", cents: -t.amount_cents, tone: "warn", badge: "Despesa prevista" });
  }
  for (const o of s.occurrences) {
    if (!inMonth(o.due_on)) continue;
    const r = ruleById.get(o.rule_id);
    if (!r) continue;
    const label = o.status === "done" ? (r.kind === "income" ? "Recebida" : "Paga") : o.status === "skipped" ? "Pulada" : r.is_subscription ? "Assinatura" : r.kind === "income" ? "Receita prevista" : "Recorrente";
    events.push({
      date: o.due_on,
      key: o.id,
      title: r.name,
      detail: r.card_id ? `Cartão ${s.cards.find((c) => c.id === r.card_id)?.name ?? ""}` : s.accounts.find((a) => a.id === r.account_id)?.name,
      cents: r.kind === "income" ? o.amount_cents : -o.amount_cents,
      tone: o.status === "pending" ? (o.due_on < s.today ? "neg" : r.kind === "income" ? "info" : "warn") : "muted",
      badge: o.status === "pending" && o.due_on < s.today ? "Atrasada" : label,
      action: o.status === "pending" ? <OccurrenceActions id={o.id} amount={o.amount_cents} today={s.today} kind={r.kind} /> : undefined,
    });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  const byDay = new Map<string, Event[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  const prev = addMonths(month, -1).slice(0, 7);
  const next = addMonths(month, 1).slice(0, 7);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Calendário"
        subtitle={<span>{formatMonthTitle(month)} · previsões não são pagamentos</span>}
        action={
          <nav aria-label="Mês" className="flex gap-2">
            <a href={`?m=${prev}`} className="grid min-h-11 place-items-center rounded-xl border border-line px-3 text-sm">← {formatMonth(`${prev}-01`)}</a>
            <a href={`?m=${next}`} className="grid min-h-11 place-items-center rounded-xl border border-line px-3 text-sm">{formatMonth(`${next}-01`)} →</a>
          </nav>
        }
      />
      {byDay.size === 0 ? (
        <Empty title="Nada neste mês" />
      ) : (
        <ol className="flex flex-col gap-3">
          {[...byDay.entries()].map(([day, list]) => (
            <li key={day}>
              <Card className={day === s.today ? "border-info/60" : ""}>
                <h2 className="mb-2 text-xs font-semibold text-muted">{formatDate(day)}{day === s.today ? " · hoje" : ""}</h2>
                <ul className="divide-y divide-line">
                  {list.map((e) => (
                    <li key={e.key} className="flex flex-col gap-2 py-2.5">
                      <div className="flex items-center gap-3 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{e.title}</p>
                          {e.detail && <p className="text-xs text-muted">{e.detail}</p>}
                        </div>
                        <Badge tone={e.tone}>{e.badge}</Badge>
                        {e.cents !== 0 && <Money cents={e.cents} tone={e.cents > 0 ? "pos" : undefined} sign={e.cents > 0} />}
                      </div>
                      {e.action}
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ol>
      )}
      <Card>
        <CardTitle action={<RuleForm options={options} />}>Recorrências e assinaturas</CardTitle>
        {s.rules.length === 0 ? (
          <Empty title="Nenhuma recorrência">Cadastre aluguel, internet, assinaturas ou receitas fixas. Cada data gera uma previsão única.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {s.rules.map((r) => (
              <li key={r.id} className={`flex items-center gap-3 py-2.5 text-sm ${r.active ? "" : "opacity-60"}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{r.name} {r.is_subscription && <Badge tone="info">Assinatura</Badge>}</p>
                  <p className="text-xs text-muted">
                    {{ weekly: "Semanal", monthly: "Mensal", yearly: "Anual" }[r.frequency]} desde {formatDate(r.start_on)}{r.end_on ? ` até ${formatDate(r.end_on)}` : ""}{!r.active ? " · inativa" : ""}
                  </p>
                </div>
                <Money cents={r.kind === "income" ? r.amount_cents : -r.amount_cents} tone={r.kind === "income" ? "pos" : undefined} sign={r.kind === "income"} />
                <RuleForm options={options} rule={r} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-muted">Lembretes são internos (alertas no Início). Notificações push não estão ativadas.</p>
    </div>
  );
}
