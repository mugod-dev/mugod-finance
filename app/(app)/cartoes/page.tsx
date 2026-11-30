import type { Metadata } from "next";
import Link from "next/link";
import { CardForm } from "./card-forms";
import { Badge, Card, Empty, Money, PageHeader, Progress } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { formatDate } from "@/lib/finance/dates";
import { invoiceOutstanding } from "@/lib/finance/cards";
import { computeOverview } from "@/lib/finance/overview";
import { formatMoney } from "@/lib/finance/money";
import { cardLabel } from "@/lib/labels";

export const metadata: Metadata = { title: "Cartões" };

export default async function CartoesPage() {
  const s = await getSnapshot();
  const o = computeOverview(s);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Cartões" subtitle="Compra no cartão vira obrigação; o caixa só muda quando você paga a fatura." action={<CardForm />} />
      {o.cards.length === 0 && <Empty title="Nenhum cartão">Cadastre seus cartões com limite, fechamento e vencimento.</Empty>}
      <ul className="grid gap-3 md:grid-cols-2">
        {o.cards.map(({ card, position, current, closedUnpaid }) => (
          <li key={card.id}>
            <Card className={card.active ? "" : "opacity-60"}>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold"><Link href={`/cartoes/${card.id}`} className="hover:underline">{cardLabel(card.name)}</Link></h2>
                  <p className="text-xs text-muted">Fecha dia {card.closing_day} · vence dia {card.due_day}</p>
                </div>
                {!card.active && <Badge>Inativo</Badge>}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-muted">Fatura atual</dt><dd className="font-semibold"><Money cents={current ? invoiceOutstanding(current) : 0} /></dd>{current && <dd className="text-xs text-muted">vence {formatDate(current.due_date)}</dd>}</div>
                <div><dt className="text-xs text-muted">Dívida total</dt><dd className="font-semibold"><Money cents={position.debtCents} /></dd><dd className="text-xs text-muted">inclui parcelas futuras</dd></div>
                <div><dt className="text-xs text-muted">Limite disponível</dt><dd><Money cents={position.availableLimitCents} tone={position.availableLimitCents < 0 ? "neg" : undefined} /></dd></div>
                {position.availablePersonalLimitCents !== null && (
                  <div><dt className="text-xs text-muted">Limite pessoal livre</dt><dd><Money cents={position.availablePersonalLimitCents} tone={position.availablePersonalLimitCents < 0 ? "neg" : undefined} /></dd></div>
                )}
              </dl>
              <div className="mt-3">
                <Progress value={card.limit_cents > 0 ? position.debtCents / card.limit_cents : 0} label={`Uso do limite do ${card.name}`} tone={position.debtCents > card.limit_cents * 0.8 ? "warn" : "pos"} />
                <p className="mt-1 text-xs text-muted">{card.limit_cents > 0 ? Math.round((position.debtCents / card.limit_cents) * 100) : 0}% do limite de {formatMoney(card.limit_cents)} em uso</p>
              </div>
              {closedUnpaid.length > 0 && (
                <p className="mt-3 text-sm text-warn">
                  ⚠ Fatura fechada a pagar: {formatMoney(closedUnpaid.reduce((a, i) => a + invoiceOutstanding(i), 0))}
                </p>
              )}
              <Link href={`/cartoes/${card.id}`} className="mt-3 inline-flex min-h-11 items-center text-sm text-info">Ver faturas e compras →</Link>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
