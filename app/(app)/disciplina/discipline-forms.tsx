"use client";

import { useState } from "react";
import { createPurchaseReview, decidePurchaseReview, deletePurchaseReview } from "@/app/actions/discipline";
import { completeWeeklyReview } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { ConfirmDelete } from "@/components/confirm-delete";
import { CheckField, MoneyField, SelectField, TextAreaField, TextField } from "@/components/fields";
import { CLASS_LABEL, type FormOptions } from "@/lib/form-options";

export function ReviewForm({ options }: { options: FormOptions }) {
  return (
    <ActionForm action={createPurchaseReview} submitLabel="Avaliar compra">
      <TextField name="description" label="O que você quer comprar?" maxLength={200} />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField name="amount" label="Preço total" />
        <TextField name="installments" label="Parcelas" type="number" inputMode="numeric" min={1} max={48} defaultValue={1} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="need" label="Necessidade" defaultValue="non_essential">
          {Object.entries(CLASS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </SelectField>
        <SelectField name="category_id" label="Categoria">
          <option value="">Sem categoria</option>
          {options.categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </SelectField>
      </div>
      <CheckField name="planned" label="Estava planejada antes de hoje" />
    </ActionForm>
  );
}

export function DecideReview({ id, needsReason, waiting }: { id: string; needsReason: boolean; waiting: boolean }) {
  const [decision, setDecision] = useState<"bought" | "avoided" | null>(null);
  if (!decision)
    return (
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setDecision("avoided")} className="min-h-11 rounded-xl border border-pos/50 px-3 text-sm">Desisti (evitada)</button>
        <button type="button" onClick={() => setDecision("bought")} className="min-h-11 rounded-xl border border-line px-3 text-sm">{waiting ? "Já comprei" : "Comprei"}</button>
        <ConfirmDelete action={deletePurchaseReview} id={id} label="Remover" warning="Remover este item da lista?" />
      </div>
    );
  return (
    <ActionForm action={decidePurchaseReview} submitLabel={decision === "avoided" ? "Registrar compra evitada" : "Registrar que comprei"} compact>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <TextAreaField
        name="justification"
        label={decision === "bought" && needsReason ? "Por que decidiu comprar? (obrigatório)" : "Comentário (opcional)"}
        maxLength={500}
        id={`j-${id}`}
      />
      <button type="button" onClick={() => setDecision(null)} className="min-h-11 text-left text-sm text-muted">Cancelar</button>
    </ActionForm>
  );
}

export function WeeklyReviewForm({ done }: { done: boolean }) {
  return (
    <ActionForm action={completeWeeklyReview} submitLabel={done ? "Atualizar revisão" : "Concluí a revisão da semana"} className="mt-3">
      <TextAreaField name="notes" label="Anotações (opcional)" maxLength={1000} />
    </ActionForm>
  );
}
