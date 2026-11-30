import type { Metadata } from "next";
import Link from "next/link";
import { AccountForms } from "./account-forms";
import { OpenQuickAdd } from "@/components/nav";
import { Badge, Card, Money, PageHeader, Stat, buttonClass } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { formatDate } from "@/lib/finance/dates";
import { liquidBalance, totalAssets } from "@/lib/finance/ledger";
import { ACCOUNT_KIND_LABEL } from "@/lib/form-options";

export const metadata: Metadata = { title: "Contas" };

export default async function ContasPage() {
  const s = await getSnapshot();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Contas"
        subtitle="Saldos calculados a partir do saldo inicial e dos lançamentos confirmados."
        action={<OpenQuickAdd tab="transfer" className={buttonClass("secondary")}>Transferir</OpenQuickAdd>}
      />
      <div className="grid grid-cols-2 gap-3">
        <Card><Stat label="Saldo líquido (corrente + dinheiro)" cents={liquidBalance(s.accounts, s.balances)} /></Card>
        <Card><Stat label="Total em contas e caixinha" cents={totalAssets(s.accounts, s.balances)} /></Card>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {s.accounts.map((a) => (
          <li key={a.id}>
            <Card className={a.active ? "" : "opacity-60"}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{a.name}</h2>
                  <p className="text-xs text-muted">
                    {ACCOUNT_KIND_LABEL[a.kind]} · saldo inicial {formatDate(a.opening_date)}
                  </p>
                </div>
                {!a.active && <Badge>Inativa</Badge>}
              </div>
              <p className="mt-3 text-2xl font-semibold"><Money cents={s.balances.get(a.id) ?? 0} tone={(s.balances.get(a.id) ?? 0) < 0 ? "neg" : undefined} /></p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/extrato?p=year&account=${a.id}`} className={buttonClass("ghost")}>Ver extrato</Link>
                <AccountForms account={a} balance={s.balances.get(a.id) ?? 0} />
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <AccountForms />
    </div>
  );
}
