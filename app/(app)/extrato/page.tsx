import type { Metadata } from "next";
import Link from "next/link";
import { PeriodFilter } from "@/components/period-filter";
import { TxEditor } from "@/components/tx-editor";
import { Badge, Card, Empty, Money, PageHeader } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { formatDate, periodRange, type PeriodKey } from "@/lib/finance/dates";
import { CLASS_LABEL, KIND_LABEL, formOptions } from "@/lib/form-options";
import { accountDelta } from "@/lib/finance/ledger";

export const metadata: Metadata = { title: "Extrato" };

type SP = Promise<Record<string, string | undefined>>;

export default async function ExtratoPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const s = await getSnapshot();
  const options = formOptions(s);
  const period = (sp.p as PeriodKey) || "month";
  const range = periodRange(period, s.today, { from: sp.from, to: sp.to });
  const q = (sp.q ?? "").trim().toLowerCase();
  const kind = sp.kind ?? "";
  const account = sp.account ?? "";
  const status = sp.status ?? "";

  const acc = new Map(s.accounts.map((a) => [a.id, a.name]));
  const cat = new Map(s.categories.map((c) => [c.id, c.name]));
  const src = new Map(s.sources.map((c) => [c.id, c.name]));
  const card = new Map(s.cards.map((c) => [c.id, c.name]));

  const txs = s.transactions.filter((t) => {
    if (t.occurred_on < range.from || t.occurred_on > range.to) return false;
    if (kind && kind !== "card" && t.kind !== kind) return false;
    if (kind === "card") return false;
    if (account && t.account_id !== account && t.to_account_id !== account) return false;
    if (status && t.status !== status) return false;
    if (q) {
      const hay = [t.description, cat.get(t.category_id ?? ""), src.get(t.source_id ?? ""), acc.get(t.account_id)].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const purchases = s.purchases.filter((p) => {
    if (kind && kind !== "card") return false;
    if (account || status) return false;
    if (p.purchased_on < range.from || p.purchased_on > range.to) return false;
    if (q && ![p.description, cat.get(p.category_id ?? ""), card.get(p.card_id)].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });

  type Row = { key: string; date: string; node: React.ReactNode };
  const rows: Row[] = [
    ...txs.map((t) => {
      const sign = t.kind === "transfer" ? 0 : accountDelta({ ...t, status: "confirmed" }, t.account_id);
      return {
        key: t.id,
        date: t.occurred_on,
        node: (
          <li key={t.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {t.description || (t.kind === "income" ? src.get(t.source_id ?? "") : cat.get(t.category_id ?? "")) || KIND_LABEL[t.kind]}
              </p>
              <p className="truncate text-xs text-muted">
                {KIND_LABEL[t.kind]} · {acc.get(t.account_id)}
                {t.to_account_id ? ` → ${acc.get(t.to_account_id)}` : ""}
                {t.category_id ? ` · ${cat.get(t.category_id)}` : ""}
                {t.classification ? ` · ${CLASS_LABEL[t.classification]}` : ""}
              </p>
            </div>
            {t.status === "planned" && <Badge tone="warn">Previsto</Badge>}
            <span className="text-right text-sm">
              {t.kind === "transfer" ? <Money cents={t.amount_cents} tone="muted" /> : <Money cents={sign} tone="auto" sign />}
            </span>
            <TxEditor tx={t} options={options} />
          </li>
        ),
      };
    }),
    ...purchases.map((p) => ({
      key: p.id,
      date: p.purchased_on,
      node: (
        <li key={p.id} className="flex items-center gap-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{p.description || cat.get(p.category_id ?? "") || "Compra no cartão"}</p>
            <p className="truncate text-xs text-muted">
              Cartão {card.get(p.card_id)} · {p.installments_count > 1 ? `${p.installments_count}x` : "à vista"} · {CLASS_LABEL[p.classification]}
            </p>
          </div>
          <Badge tone="info">Cartão</Badge>
          <Money cents={p.total_cents} tone="muted" />
          <Link href={`/cartoes/${p.card_id}#compra-${p.id}`} className="grid size-11 place-items-center rounded-lg text-xs text-info hover:bg-surface-2">
            Ver
          </Link>
        </li>
      ),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const byDate = new Map<string, Row[]>();
  for (const r of rows) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);

  return (
    <div>
      <PageHeader title="Extrato" subtitle={`${formatDate(range.from)} a ${formatDate(range.to)} · ${rows.length} lançamento${rows.length === 1 ? "" : "s"}`} />
      <Card className="mb-4">
        <PeriodFilter
          period={period}
          from={range.from}
          to={range.to}
          extra={
            <>
              <input name="q" defaultValue={sp.q} placeholder="Buscar descrição, categoria…" aria-label="Buscar" className="min-h-11 rounded-xl border border-line bg-bg px-3 text-base" />
              <select name="kind" defaultValue={kind} aria-label="Tipo" className="min-h-11 rounded-xl border border-line bg-bg px-3">
                <option value="">Todos os tipos</option>
                {Object.entries(KIND_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
                <option value="card">Compras no cartão</option>
              </select>
              <select name="account" defaultValue={account} aria-label="Conta" className="min-h-11 rounded-xl border border-line bg-bg px-3">
                <option value="">Todas as contas</option>
                {s.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <select name="status" defaultValue={status} aria-label="Situação" className="min-h-11 rounded-xl border border-line bg-bg px-3">
                <option value="">Confirmados e previstos</option>
                <option value="confirmed">Só confirmados</option>
                <option value="planned">Só previstos</option>
              </select>
            </>
          }
        />
      </Card>
      {rows.length === 0 ? (
        <Empty title="Nenhum lançamento neste filtro">Use o botão Adicionar para registrar.</Empty>
      ) : (
        <div className="flex flex-col gap-4">
          {[...byDate.entries()].map(([date, list]) => (
            <Card key={date} className="py-2">
              <h2 className="pt-1 text-xs font-semibold text-muted">{formatDate(date)}</h2>
              <ul className="divide-y divide-line">{list.map((r) => r.node)}</ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
