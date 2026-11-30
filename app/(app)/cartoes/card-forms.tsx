"use client";

import { useState } from "react";
import { addCardAdjustment, deleteCardAdjustment, deleteCardPurchase, moveInstallment, payInvoice, saveCard } from "@/app/actions/cards";
import { ActionForm } from "@/components/action-form";
import { ConfirmDelete } from "@/components/confirm-delete";
import { CheckField, MoneyField, SelectField, TextField } from "@/components/fields";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui";
import { centsToInput } from "@/lib/finance/money";
import type { Card } from "@/lib/finance/types";

export function CardForm({ card }: { card?: Card }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title={card ? `Editar ${card.name}` : "Novo cartão"} trigger={<Button variant={card ? "ghost" : "secondary"}>{card ? "Editar cartão" : "+ Novo cartão"}</Button>}>
      <ActionForm action={saveCard} submitLabel="Salvar cartão" onSuccess={() => setOpen(false)}>
        {card && <input type="hidden" name="id" value={card.id} />}
        <TextField name="name" label="Nome" defaultValue={card?.name} maxLength={60} />
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField name="limit" label="Limite do banco" defaultValue={card ? centsToInput(card.limit_cents) : undefined} />
          <MoneyField name="personal_limit" label="Limite pessoal (opcional)" defaultValue={card?.personal_limit_cents != null ? centsToInput(card.personal_limit_cents) : undefined} />
          <TextField name="closing_day" label="Dia do fechamento" type="number" inputMode="numeric" min={1} max={31} defaultValue={card?.closing_day} />
          <TextField name="due_day" label="Dia do vencimento" type="number" inputMode="numeric" min={1} max={31} defaultValue={card?.due_day} />
        </div>
        <MoneyField
          name="limit_adjustment"
          label="Ajuste de conciliação do limite (opcional)"
          defaultValue={card && card.limit_adjustment_cents !== 0 ? centsToInput(card.limit_adjustment_cents) : undefined}
          hint="Use se o limite disponível do banco for diferente do calculado (positivo libera, negativo reduz)."
        />
        {card && <CheckField name="active" label="Cartão ativo" defaultChecked={card.active} />}
        {card && <p className="text-xs text-muted">Mudar fechamento/vencimento vale para faturas novas; faturas já criadas mantêm as datas.</p>}
      </ActionForm>
    </Sheet>
  );
}

export function PayInvoiceForm({ invoiceId, outstanding, accounts, today, label }: { invoiceId: string; outstanding: number; accounts: { id: string; name: string }[]; today: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title={`Pagar ${label}`} description="Pagamento reduz caixa e dívida. Não é uma nova despesa." trigger={<Button variant="primary">Pagar</Button>}>
      <ActionForm action={payInvoice} submitLabel="Registrar pagamento" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="invoice_id" value={invoiceId} />
        <MoneyField name="amount" label="Valor pago" defaultValue={centsToInput(outstanding)} hint="Pode ser parcial; o restante continua em aberto. Juros só quando você lançar." />
        <SelectField name="account_id" label="Pago com a conta">
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </SelectField>
        <TextField name="paid_on" label="Data do pagamento" type="date" defaultValue={today} />
      </ActionForm>
    </Sheet>
  );
}

export function AdjustmentForm({ invoiceId, purchases, today, label }: { invoiceId: string; purchases: { id: string; label: string }[]; today: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("refund");
  return (
    <Sheet open={open} onOpenChange={setOpen} title={`Lançar na ${label}`} trigger={<Button variant="ghost">Estorno / juros</Button>}>
      <ActionForm action={addCardAdjustment} submitLabel="Lançar" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="invoice_id" value={invoiceId} />
        <SelectField name="kind" label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="refund">Estorno de compra</option>
          <option value="credit">Crédito avulso</option>
          <option value="interest">Juros</option>
          <option value="fee">Tarifa / IOF</option>
        </SelectField>
        {kind === "refund" && (
          <SelectField name="purchase_id" label="Compra estornada">
            {purchases.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </SelectField>
        )}
        <MoneyField name="amount" label="Valor" />
        <TextField name="occurred_on" label="Data" type="date" defaultValue={today} />
        <TextField name="description" label="Descrição (opcional)" maxLength={200} />
      </ActionForm>
    </Sheet>
  );
}

export function PurchaseActions({ purchaseId, installments, cardId }: { purchaseId: string; installments: { id: string; idx: number; competence: string }[]; cardId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title="Compra no cartão" trigger={<Button variant="ghost">Gerenciar</Button>}>
      <div className="flex flex-col gap-5">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Corrigir a fatura de uma parcela</h3>
          <ActionForm action={moveInstallment} submitLabel="Mover parcela" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="card_id" value={cardId} />
            <SelectField name="installment_id" label="Parcela">
              {installments.map((i) => (
                <option key={i.id} value={i.id}>Parcela {i.idx} (fatura {i.competence.slice(5, 7)}/{i.competence.slice(0, 4)})</option>
              ))}
            </SelectField>
            <TextField name="competence" label="Nova fatura (mês)" type="month" />
          </ActionForm>
        </div>
        <ConfirmDelete action={deleteCardPurchase} id={purchaseId} label="Excluir compra" warning="Remove a compra e todas as parcelas das faturas. Se alguma fatura já fechou, será pedida confirmação extra." onDone={() => setOpen(false)} />
      </div>
    </Sheet>
  );
}

export function DeleteAdjustment({ id }: { id: string }) {
  return <ConfirmDelete action={deleteCardAdjustment} id={id} label="Excluir" warning="Excluir este lançamento da fatura?" />;
}
