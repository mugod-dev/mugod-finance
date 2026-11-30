"use client";

import { useState } from "react";
import { deleteMyAccount, saveCategory, savePreferences, saveSource } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { CheckField, MoneyField, SelectField, TextField } from "@/components/fields";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui";
import type { Category, SettingsRow, Source } from "@/lib/db-types";
import { centsToInput } from "@/lib/finance/money";
import { CLASS_LABEL } from "@/lib/form-options";

export function PreferencesForm({ settings }: { settings: SettingsRow }) {
  return (
    <ActionForm action={savePreferences} submitLabel="Salvar preferências">
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField name="goal_min" label="Meta mínima mensal" defaultValue={centsToInput(settings.goal_min_cents)} />
        <MoneyField name="goal_ideal" label="Meta ideal mensal" defaultValue={centsToInput(settings.goal_ideal_cents)} />
        <TextField name="contribution_pct" label="Sugestão de aporte por recebimento (%)" inputMode="decimal" defaultValue={String(settings.contribution_bps / 100).replace(".", ",")} />
        <TextField name="horizon_days" label="Horizonte do dinheiro livre (dias)" type="number" inputMode="numeric" min={1} max={365} defaultValue={settings.horizon_days ?? ""} hint="Vazio = até o fim do mês." />
        <MoneyField name="provision" label="Essenciais do mês a lançar (provisão)" defaultValue={centsToInput(settings.essential_provision_cents)} hint="Valor mensal; o que você lança de essencial no mês é descontado dele." />
        <TextField name="impulse_wait_hours" label="Espera para compra impulsiva (horas)" type="number" inputMode="numeric" min={1} max={720} defaultValue={settings.impulse_wait_hours} />
        <SelectField name="theme" label="Tema" defaultValue={settings.theme}>
          <option value="dark">Escuro</option>
          <option value="light">Claro</option>
        </SelectField>
      </div>
      <CheckField name="goal_paused" label="Meta pausada (renda insuficiente)" defaultChecked={settings.goal_paused} />
      <CheckField name="strict_mode" label="Modo rigoroso" hint="Compras não essenciais não planejadas também passam pela espera." defaultChecked={settings.strict_mode} />
    </ActionForm>
  );
}

export function CategoryForm({ category }: { category?: Category }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title={category ? `Editar ${category.name}` : "Nova categoria"} trigger={<Button variant="ghost">{category ? "Editar" : "+ Nova"}</Button>}>
      <ActionForm action={saveCategory} submitLabel="Salvar categoria" onSuccess={() => setOpen(false)}>
        {category && <input type="hidden" name="id" value={category.id} />}
        <TextField name="name" label="Nome" defaultValue={category?.name} maxLength={60} />
        <SelectField name="default_classification" label="Classificação padrão" defaultValue={category?.default_classification ?? "non_essential"}>
          {Object.entries(CLASS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </SelectField>
        <CheckField name="is_professional" label="Gasto profissional" defaultChecked={category?.is_professional} />
        {category && <CheckField name="active" label="Ativa" defaultChecked={category.active} />}
      </ActionForm>
    </Sheet>
  );
}

export function SourceForm({ source }: { source?: Source }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title={source ? `Editar ${source.name}` : "Nova fonte"} trigger={<Button variant="ghost">{source ? "Editar" : "+ Nova"}</Button>}>
      <ActionForm action={saveSource} submitLabel="Salvar fonte" onSuccess={() => setOpen(false)}>
        {source && <input type="hidden" name="id" value={source.id} />}
        <TextField name="name" label="Nome" defaultValue={source?.name} maxLength={60} />
        <TextField name="color" label="Cor" type="color" defaultValue={source?.color ?? "#35D49A"} className="h-11 p-1" />
        <MoneyField name="monthly_target" label="Meta mensal (opcional)" defaultValue={source?.monthly_target_cents ? centsToInput(source.monthly_target_cents) : undefined} />
        {source && <CheckField name="active" label="Ativa" defaultChecked={source.active} />}
      </ActionForm>
    </Sheet>
  );
}

export function DeleteAccountForm() {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center text-sm text-neg">Excluir minha conta e todos os dados</summary>
      <p className="my-2 text-sm text-muted">Apaga permanentemente contas, lançamentos, cartões, metas e o seu login. Não dá para desfazer. Exporte um backup antes.</p>
      <ActionForm action={deleteMyAccount} submitLabel="Excluir definitivamente" submitVariant="danger">
        <TextField name="confirmation" label="Digite EXCLUIR MINHA CONTA para confirmar" autoComplete="off" />
      </ActionForm>
    </details>
  );
}
