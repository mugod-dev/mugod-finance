"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { confirmPlanned, createRefund, deleteTransaction, updateTransaction } from "@/app/actions/money";
import type { Tx } from "@/lib/finance/types";
import { CLASS_LABEL, KIND_LABEL, type FormOptions } from "@/lib/form-options";
import { centsToInput } from "@/lib/finance/money";
import { ActionForm } from "./action-form";
import { ConfirmDelete } from "./confirm-delete";
import { MoneyField, SelectField, TextField } from "./fields";
import { Sheet } from "./sheet";

export function TxEditor({ tx, options }: { tx: Tx; options: FormOptions }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const editable = tx.kind !== "card_payment";
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={`${KIND_LABEL[tx.kind]}${tx.status === "planned" ? " prevista" : ""}`}
      trigger={
        <button type="button" className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-2" aria-label={`Editar ${tx.description ?? KIND_LABEL[tx.kind]}`}>
          <Pencil className="size-4" aria-hidden />
        </button>
      }
    >
      <div className="flex flex-col gap-5">
        {tx.status === "planned" && (
          <ActionForm action={confirmPlanned} submitLabel={tx.kind === "income" ? "Confirmar que recebi" : "Confirmar que paguei"} onSuccess={close} compact>
            <input type="hidden" name="id" value={tx.id} />
            <TextField name="occurred_on" label="Data efetiva" type="date" defaultValue={options.today} id={`c-${tx.id}`} />
          </ActionForm>
        )}
        {editable ? (
          <ActionForm action={updateTransaction} submitLabel="Salvar alterações" onSuccess={close}>
            <input type="hidden" name="id" value={tx.id} />
            <input type="hidden" name="kind" value={tx.kind} />
            {(tx.kind === "income" || tx.kind === "expense") && <input type="hidden" name="status" value={tx.status} />}
            <MoneyField name="amount" label="Valor" defaultValue={centsToInput(tx.amount_cents)} id={`a-${tx.id}`} />
            <TextField name="occurred_on" label="Data" type="date" defaultValue={tx.occurred_on} id={`d-${tx.id}`} />
            {(tx.kind === "income" || tx.kind === "expense" || tx.kind === "transfer") && (
              <SelectField name="account_id" label={tx.kind === "transfer" ? "De" : "Conta"} defaultValue={tx.account_id} id={`ac-${tx.id}`}>
                {options.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </SelectField>
            )}
            {tx.kind === "transfer" && (
              <SelectField name="to_account_id" label="Para" defaultValue={tx.to_account_id ?? undefined} id={`to-${tx.id}`}>
                {options.accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </SelectField>
            )}
            {tx.kind === "expense" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField name="category_id" label="Categoria" defaultValue={tx.category_id ?? undefined} id={`cat-${tx.id}`}>
                  <option value="">Sem categoria</option>
                  {options.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </SelectField>
                <SelectField name="classification" label="Classificação" defaultValue={tx.classification ?? "non_essential"} id={`cl-${tx.id}`}>
                  {Object.entries(CLASS_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </SelectField>
              </div>
            )}
            {(tx.kind === "income" || tx.kind === "expense") && (
              <SelectField name="source_id" label={tx.kind === "income" ? "Fonte" : "Custo profissional de"} defaultValue={tx.source_id ?? ""} id={`src-${tx.id}`}>
                <option value="">Nenhuma</option>
                {options.sources.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </SelectField>
            )}
            <TextField name="description" label="Descrição" defaultValue={tx.description ?? ""} maxLength={200} id={`ds-${tx.id}`} />
          </ActionForm>
        ) : (
          <p className="text-sm text-muted">Pagamento de fatura não pode ser editado. Se estiver errado, exclua e registre de novo pela página do cartão.</p>
        )}
        {tx.kind === "expense" && tx.status === "confirmed" && (
          <details>
            <summary className="min-h-11 cursor-pointer content-center text-sm text-info">Registrar estorno desta despesa</summary>
            <ActionForm action={createRefund} submitLabel="Registrar estorno" onSuccess={close} className="mt-2">
              <input type="hidden" name="refund_of" value={tx.id} />
              <MoneyField name="amount" label="Valor estornado" defaultValue={centsToInput(tx.amount_cents)} id={`r-${tx.id}`} />
              <TextField name="occurred_on" label="Data do estorno" type="date" defaultValue={options.today} id={`rd-${tx.id}`} />
            </ActionForm>
          </details>
        )}
        <ConfirmDelete action={deleteTransaction} id={tx.id} warning="Excluir remove o lançamento e recalcula saldos, metas e relatórios. Não dá para desfazer." onDone={close} />
      </div>
    </Sheet>
  );
}
