import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdjustmentForm, CardForm, DeleteAdjustment, DeletePayment, PayInvoiceForm, PurchaseActions } from "../card-forms";
import { InlineEdit } from "@/components/inline-edit";
import { centsToInput } from "@/lib/finance/money";
import { Badge, Card, CardTitle, Empty, Money, PageHeader, Stat } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { formatDate, formatMonth, formatMonthTitle } from "@/lib/finance/dates";
import { cardLabel } from "@/lib/labels";
import { cardPosition, currentOpenCompetence, invoiceDates, invoiceOutstanding, invoiceStatus, invoiceTotal, upcomingCompetences, type InvoiceStatus } from "@/lib/finance/cards";
import { formatMoney, sum } from "@/lib/finance/money";
import { CLASS_LABEL } from "@/lib/form-options";
import type { InvoiceRow } from "@/lib/db-types";

export const metadata: Metadata = { title: "Cartão" };

const STATUS: Record<InvoiceStatus, { label: string; tone: "pos" | "neg" | "warn" | "info" | "muted" }> = {
  open: { label: "Aberta", tone: "info" },
  future: { label: "Futura", tone: "muted" },
  closed: { label: "Fechada", tone: "warn" },
  overdue: { label: "Vencida", tone: "neg" },
  paid: { label: "Paga", tone: "pos" },
};

export default async function CartaoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSnapshot();
  const card = s.cards.find((c) => c.id === id);
  if (!card) notFound();
  const today = s.today;
  const invoices = s.invoices.filter((i) => i.card_id === id);
  const position = cardPosition(card, invoices);
  const openComp = currentOpenCompetence(today, card.closing_day);
  const purchases = s.purchases.filter((p) => p.card_id === id);
  const purchaseById = new Map(purchases.map((p) => [p.id, p]));
  const txById = new Map(s.transactions.map((t) => [t.id, t]));
  const cat = new Map(s.categories.map((c) => [c.id, c.name]));
  const liquidAccounts = s.accounts.filter((a) => a.active && (a.kind === "checking" || a.kind === "cash")).map((a) => ({ id: a.id, name: a.name }));
  const purchaseOptions = purchases.map((p) => ({ id: p.id, label: `${formatDate(p.purchased_on)} · ${p.description || cat.get(p.category_id ?? "") || "Compra"} · ${formatMoney(p.total_cents)}` }));

  const byComp = new Map(invoices.map((i) => [i.competence, i]));
  const upcoming = upcomingCompetences(today, card.closing_day, 12).map(
    (c) =>
      byComp.get(c) ??
      ({ invoice_id: "", card_id: id, card_name: card.name, ...invoiceDates(c, card.closing_day, card.due_day), charges_cents: 0, fees_cents: 0, credits_cents: 0, paid_cents: 0 } as InvoiceRow),
  );
  const past = invoices.filter((i) => i.competence < openComp).reverse();
  const toPay = past.filter((i) => invoiceOutstanding(i) > 0);
  const history = past.filter((i) => invoiceOutstanding(i) <= 0);
  const later = invoices.filter((i) => i.competence > upcoming[upcoming.length - 1].competence);

  const renderInvoice = (inv: InvoiceRow) => {
    const status = invoiceStatus(inv, today, openComp);
    const outstanding = invoiceOutstanding(inv);
    const items = s.installments.filter((x) => inv.invoice_id && x.invoice_id === inv.invoice_id);
    const adj = s.adjustments.filter((a) => inv.invoice_id && a.invoice_id === inv.invoice_id);
    const pays = s.payments.filter((p) => p.invoice_id === inv.invoice_id).map((p) => txById.get(p.transaction_id)).filter(Boolean);
    const label = `fatura ${formatMonth(inv.competence)}`;
    return (
      <li key={inv.competence} className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-medium">{formatMonthTitle(inv.competence)}</p>
            <p className="text-xs text-muted">Fecha {formatDate(inv.closing_date)} · vence {formatDate(inv.due_date)}</p>
          </div>
          <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
        </div>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-muted">Total</dt>
            <dd>
              <InlineEdit
                entity="invoice_total"
                id={id}
                field="total_cents"
                type="money"
                prefix="R$"
                extra={{ competence: inv.competence }}
                value={centsToInput(invoiceTotal(inv))}
                display={<Money cents={invoiceTotal(inv)} />}
                label={`total da fatura de ${formatMonth(inv.competence)}`}
                className="w-32"
              />
            </dd>
          </div>
          <div><dt className="text-xs text-muted">Pago</dt><dd><Money cents={inv.paid_cents} /></dd></div>
          <div><dt className="text-xs text-muted">{outstanding < 0 ? "Crédito" : "Em aberto"}</dt><dd className="font-semibold"><Money cents={Math.abs(outstanding)} tone={outstanding < 0 ? "pos" : undefined} /></dd></div>
        </dl>
        {inv.invoice_id && (
          <div className="mt-2 flex flex-wrap gap-2">
            {outstanding > 0 && <PayInvoiceForm invoiceId={inv.invoice_id} outstanding={outstanding} accounts={liquidAccounts} today={today} label={label} />}
            <AdjustmentForm invoiceId={inv.invoice_id} purchases={purchaseOptions} today={today} label={label} />
          </div>
        )}
        {(items.length > 0 || adj.length > 0 || pays.length > 0) && (
          <details className="mt-2 text-sm">
            <summary className="min-h-11 cursor-pointer content-center text-info">Itens da fatura ({items.length + adj.length + pays.length})</summary>
            <ul className="divide-y divide-line">
              {items.map((x) => {
                const p = purchaseById.get(x.purchase_id);
                return (
                  <li key={x.id} className="flex justify-between gap-3 py-2">
                    <span>
                      {p?.description || cat.get(p?.category_id ?? "") || "Compra"}
                      <span className="text-xs text-muted"> · {p && formatDate(p.purchased_on)}{p && p.installments_count > 1 ? ` · ${x.idx}/${p.installments_count}` : ""}</span>
                    </span>
                    <Money cents={x.amount_cents} />
                  </li>
                );
              })}
              {adj.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    {{ refund: "Estorno", credit: "Crédito", interest: "Juros", fee: "Tarifa", opening: "Saldo inicial", adjust_up: "Ajuste (+)", adjust_down: "Ajuste (−)" }[a.kind]}
                    {a.description ? ` · ${a.description}` : ""}
                  </span>
                  <span className="flex items-center gap-1">
                    <Money cents={["refund", "credit", "adjust_down"].includes(a.kind) ? -a.amount_cents : a.amount_cents} tone={["refund", "credit", "adjust_down"].includes(a.kind) ? "pos" : undefined} />
                    <DeleteAdjustment id={a.id} />
                  </span>
                </li>
              ))}
              {pays.map((t) => (
                <li key={t!.id} className="flex items-center justify-between gap-3 py-2 text-pos">
                  <span>Pagamento {formatDate(t!.occurred_on)}</span>
                  <span className="flex items-center gap-1">
                    <Money cents={-t!.amount_cents} tone="pos" />
                    <DeletePayment id={t!.id} />
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={cardLabel(card.name)} subtitle={`Fecha dia ${card.closing_day} · vence dia ${card.due_day}`} action={<CardForm card={card} />} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Dívida total" cents={position.debtCents} hint="Abertas, fechadas e parcelas futuras" /></Card>
        <Card><Stat label="Limite disponível" cents={position.availableLimitCents} tone={position.availableLimitCents < 0 ? "neg" : undefined} hint={`de ${formatMoney(card.limit_cents)}`} /></Card>
        {position.availablePersonalLimitCents !== null && <Card><Stat label="Limite pessoal livre" cents={position.availablePersonalLimitCents} tone={position.availablePersonalLimitCents < 0 ? "neg" : undefined} /></Card>}
        <Card><Stat label="A pagar já fechado" cents={sum(toPay.map(invoiceOutstanding))} /></Card>
      </div>
      {toPay.length > 0 && (
        <Card>
          <CardTitle>Fechadas a pagar</CardTitle>
          <ul className="flex flex-col gap-3">{toPay.map(renderInvoice)}</ul>
        </Card>
      )}
      <Card>
        <CardTitle>Fatura atual e próximas 12</CardTitle>
        <ul className="flex flex-col gap-3">{[...upcoming, ...later].map(renderInvoice)}</ul>
      </Card>
      <Card>
        <CardTitle>Compras ({purchases.length})</CardTitle>
        {purchases.length === 0 ? (
          <Empty title="Nenhuma compra neste cartão" />
        ) : (
          <ul className="divide-y divide-line">
            {purchases.map((p) => {
              const inst = s.installments.filter((x) => x.purchase_id === p.id).sort((a, b) => a.idx - b.idx);
              const remaining = sum(inst.filter((x) => x.competence >= openComp).map((x) => x.amount_cents));
              return (
                <li key={p.id} id={`compra-${p.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.description || cat.get(p.category_id ?? "") || "Compra"}</p>
                    <p className="text-xs text-muted">
                      {formatDate(p.purchased_on)} · {p.installments_count > 1 ? `${p.installments_count}x de ${formatMoney(inst[0]?.amount_cents ?? 0)}` : "à vista"} · {CLASS_LABEL[p.classification]}
                      {p.installments_count > 1 && ` · a vencer ${formatMoney(remaining)}`}
                    </p>
                  </div>
                  <Money cents={p.total_cents} />
                  <PurchaseActions purchase={p} cardId={id} installments={inst.map((x) => ({ id: x.id!, idx: x.idx, competence: x.competence }))} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {history.length > 0 && (
        <Card>
          <CardTitle>Histórico de faturas pagas</CardTitle>
          <ul className="flex flex-col gap-3">{history.map(renderInvoice)}</ul>
        </Card>
      )}
    </div>
  );
}
