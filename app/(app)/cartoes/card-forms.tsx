"use client";

import { useState } from "react";
import { addCardAdjustment, deleteCardAdjustment, deleteCardPurchase, moveInstallment, payInvoice, saveCard, updateCardPurchase } from "@/app/actions/cards";
import { deleteTransaction } from "@/app/actions/money";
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
    <Sheet open={open} onOpenChange={setOpen} title={`Pagar ${label}`} description="Pagamento reduz caixa e dívida. Não é uma nova despesa." trigger={<Button variant="primary">Pagar / marcar paga</Button>}>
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

export function PurchaseActions({
  purchase,
  installments,
  cardId,
  trigger,
}: {
  purchase: { id: string; total_cents: number; installments_count: number; purchased_on: string; description: string | null };
  installments: { id: string; idx: number; competence: string }[];
  cardId: string;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title={purchase.description || "Compra no cartão"} trigger={trigger ?? <Button variant="ghost">Editar</Button>}>
      <div className="flex flex-col gap-6">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Corrigir valor, parcelas ou data</h3>
          <ActionForm action={updateCardPurchase} submitLabel="Salvar correção" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="id" value={purchase.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <MoneyField name="amount" label="Valor total" defaultValue={centsToInput(purchase.total_cents)} id={`pa-${purchase.id}`} />
              <TextField name="installments" label="Parcelas" type="number" inputMode="numeric" min={1} max={48} defaultValue={purchase.installments_count} id={`pi-${purchase.id}`} />
              <TextField name="purchased_on" label="Data da compra" type="date" defaultValue={purchase.purchased_on} id={`pd-${purchase.id}`} />
              <TextField name="first_competence" label="Fatura da 1ª parcela (opcional)" type="month" id={`pf-${purchase.id}`} hint="Vazio = calcula pelo fechamento." />
            </div>
          </ActionForm>
        </div>
        {installments.length > 1 && (
          <div>
            <h3 className="mb-2 text-sm font-semibold">Mover uma parcela para outra fatura</h3>
            <ActionForm action={moveInstallment} submitLabel="Mover parcela" onSuccess={() => setOpen(false)}>
              <input type="hidden" name="card_id" value={cardId} />
              <SelectField name="installment_id" label="Parcela" id={`mi-${purchase.id}`}>
                {installments.map((i) => (
                  <option key={i.id} value={i.id}>Parcela {i.idx} (fatura {i.competence.slice(5, 7)}/{i.competence.slice(0, 4)})</option>
                ))}
              </SelectField>
              <TextField name="competence" label="Nova fatura (mês)" type="month" id={`mc-${purchase.id}`} />
            </ActionForm>
          </div>
        )}
        <ConfirmDelete action={deleteCardPurchase} id={purchase.id} label="Excluir compra" warning="Remove a compra e todas as parcelas das faturas. Se alguma fatura já fechou, será pedida confirmação extra." onDone={() => setOpen(false)} />
      </div>
    </Sheet>
  );
}

export function DeletePayment({ id }: { id: string }) {
  return <ConfirmDelete action={deleteTransaction} id={id} label="Desfazer" warning="Desfazer este pagamento? O valor volta para a conta e a fatura fica em aberto de novo." />;
}

export function DeleteAdjustment({ id }: { id: string }) {
  return <ConfirmDelete action={deleteCardAdjustment} id={id} label="Excluir" warning="Excluir este lançamento da fatura?" />;
}
