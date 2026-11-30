"use client";

import { cardLabel } from "@/lib/labels";
import { useState } from "react";
import { confirmOccurrence, saveRule, skipOccurrence } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { CheckField, MoneyField, Segmented, SelectField, TextField } from "@/components/fields";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui";
import type { Rule } from "@/lib/db-types";
import { centsToInput } from "@/lib/finance/money";
import { CLASS_LABEL, type FormOptions } from "@/lib/form-options";

export function OccurrenceActions({ id, amount, today, kind }: { id: string; amount: number; today: string; kind: "income" | "expense" }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Sheet open={open} onOpenChange={setOpen} title={kind === "income" ? "Confirmar recebimento" : "Confirmar pagamento"} description="Cria o lançamento real uma única vez." trigger={<Button variant="secondary">Confirmar</Button>}>
        <ActionForm action={confirmOccurrence} submitLabel="Confirmar e lançar" onSuccess={() => setOpen(false)}>
          <input type="hidden" name="id" value={id} />
          <MoneyField name="amount" label="Valor efetivo" defaultValue={centsToInput(amount)} id={`oa-${id}`} />
          <TextField name="occurred_on" label="Data" type="date" defaultValue={today} id={`od-${id}`} />
        </ActionForm>
      </Sheet>
      <ActionForm action={skipOccurrence} submitLabel="Pular" submitVariant="ghost" compact>
        <input type="hidden" name="id" value={id} />
      </ActionForm>
    </div>
  );
}

export function RuleForm({ options, rule }: { options: FormOptions; rule?: Rule }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"income" | "expense">(rule?.kind ?? "expense");
  const method = rule ? (rule.card_id ? `card:${rule.card_id}` : `acc:${rule.account_id}`) : undefined;
  return (
    <Sheet open={open} onOpenChange={setOpen} title={rule ? `Editar ${rule.name}` : "Nova recorrência"} description={rule ? "Mudanças valem de hoje em diante; ocorrências passadas não mudam." : undefined} trigger={<Button variant="ghost">{rule ? "Editar" : "+ Nova"}</Button>}>
      <ActionForm action={saveRule} submitLabel="Salvar recorrência" onSuccess={() => setOpen(false)}>
        {rule && <input type="hidden" name="id" value={rule.id} />}
        <Segmented label="Tipo" name="kind" value={kind} onChange={setKind} options={[{ value: "expense", label: "Despesa" }, { value: "income", label: "Receita" }]} />
        <TextField name="name" label="Nome" defaultValue={rule?.name} maxLength={80} placeholder="Ex.: Internet, Aluguel, Spotify" />
        <MoneyField name="amount" label="Valor" defaultValue={rule ? centsToInput(rule.amount_cents) : undefined} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="frequency" label="Frequência" defaultValue={rule?.frequency ?? "monthly"}>
            <option value="monthly">Mensal</option>
            <option value="weekly">Semanal</option>
            <option value="yearly">Anual</option>
          </SelectField>
          <SelectField name="method" label={kind === "income" ? "Conta de destino" : "Paga com"} defaultValue={method}>
            {options.accounts.map((a) => (
              <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>
            ))}
            {kind === "expense" && options.cards.map((c) => (
              <option key={c.id} value={`card:${c.id}`}>{cardLabel(c.name)}</option>
            ))}
          </SelectField>
          <TextField name="start_on" label="Primeira data" type="date" defaultValue={rule?.start_on ?? options.today} />
          <TextField name="end_on" label="Última data (opcional)" type="date" defaultValue={rule?.end_on ?? ""} />
        </div>
        {kind === "expense" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField name="category_id" label="Categoria" defaultValue={rule?.category_id ?? undefined}>
              <option value="">Sem categoria</option>
              {options.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SelectField>
            <SelectField name="classification" label="Classificação" defaultValue={rule?.classification ?? "essential"}>
              {Object.entries(CLASS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </SelectField>
          </div>
        ) : null}
        <SelectField name="source_id" label={kind === "income" ? "Fonte" : "Custo profissional de (opcional)"} defaultValue={rule?.source_id ?? ""}>
          <option value="">Nenhuma</option>
          {options.sources.map((x) => (
            <option key={x.id} value={x.id}>{x.name}</option>
          ))}
        </SelectField>
        <CheckField name="is_subscription" label="É uma assinatura" defaultChecked={rule?.is_subscription} />
        {rule && <CheckField name="active" label="Ativa" defaultChecked={rule.active} />}
      </ActionForm>
    </Sheet>
  );
}
