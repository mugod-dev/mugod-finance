"use client";

import { useState } from "react";
import { reconcileAccount } from "@/app/actions/money";
import { saveAccount } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { CheckField, MoneyField, SelectField, TextField } from "@/components/fields";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui";
import { centsToInput, formatMoney } from "@/lib/finance/money";
import { todayISO } from "@/lib/finance/dates";
import type { Account } from "@/lib/finance/types";
import { ACCOUNT_KIND_LABEL } from "@/lib/form-options";

export function AccountForms({ account, balance }: { account?: Account; balance?: number }) {
  const [open, setOpen] = useState(false);
  const [reconcile, setReconcile] = useState(false);
  if (!account) {
    return (
      <Sheet open={open} onOpenChange={setOpen} title="Nova conta" trigger={<Button variant="secondary">+ Nova conta</Button>}>
        <AccountFields onDone={() => setOpen(false)} />
      </Sheet>
    );
  }
  return (
    <>
      <Sheet open={reconcile} onOpenChange={setReconcile} title={`Conciliar ${account.name}`} description="Informe o saldo que aparece no app do banco agora. A diferença vira um ajuste explícito." trigger={<Button variant="ghost">Conciliar</Button>}>
        <p className="mb-3 text-sm">Saldo no Mugod: <strong className="tabular">{formatMoney(balance ?? 0)}</strong></p>
        <ActionForm action={reconcileAccount} submitLabel="Registrar ajuste" onSuccess={() => setReconcile(false)}>
          <input type="hidden" name="account_id" value={account.id} />
          <MoneyField name="real_balance" label="Saldo real no banco" />
          <TextField name="description" label="Motivo (opcional)" placeholder="Ex.: tarifa não lançada" maxLength={200} />
        </ActionForm>
      </Sheet>
      <Sheet open={open} onOpenChange={setOpen} title={`Editar ${account.name}`} trigger={<Button variant="ghost">Editar</Button>}>
        <AccountFields account={account} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

function AccountFields({ account, onDone }: { account?: Account; onDone: () => void }) {
  return (
    <ActionForm action={saveAccount} submitLabel="Salvar conta" onSuccess={onDone}>
      {account && <input type="hidden" name="id" value={account.id} />}
      <TextField name="name" label="Nome" defaultValue={account?.name} maxLength={60} />
      <SelectField name="kind" label="Tipo" defaultValue={account?.kind ?? "checking"}>
        {Object.entries(ACCOUNT_KIND_LABEL).map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField name="opening_balance" label="Saldo inicial" defaultValue={account ? centsToInput(account.opening_balance_cents) : undefined} hint="Saldo no início do dia abaixo." />
        <TextField name="opening_date" label="Data do saldo inicial" type="date" defaultValue={account?.opening_date ?? todayISO()} />
      </div>
      {account && <CheckField name="active" label="Conta ativa" defaultChecked={account.active} hint="Contas inativas somem dos formulários, mas o histórico continua." />}
    </ActionForm>
  );
}
