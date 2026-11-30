"use client";

import { useState } from "react";
import { saveGoal, saveMonthlyGoal } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { CheckField, MoneyField, TextField } from "@/components/fields";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui";
import type { Goal } from "@/lib/db-types";
import { centsToInput } from "@/lib/finance/money";

export function MonthlyGoalForm({ min, ideal, paused }: { min: number; ideal: number; paused: boolean }) {
  return (
    <ActionForm action={saveMonthlyGoal} submitLabel="Salvar meta">
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField name="goal_min" label="Mínima" defaultValue={centsToInput(min)} />
        <MoneyField name="goal_ideal" label="Ideal" defaultValue={centsToInput(ideal)} />
      </div>
      <CheckField name="goal_paused" label="Pausar meta neste período (renda insuficiente)" defaultChecked={paused} />
    </ActionForm>
  );
}

export function GoalForms({ goal }: { goal?: Goal }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title={goal ? `Editar ${goal.name}` : "Nova meta"} trigger={<Button variant="ghost">{goal ? "Editar" : "+ Nova meta"}</Button>}>
      <ActionForm action={saveGoal} submitLabel="Salvar meta" onSuccess={() => setOpen(false)}>
        {goal && <input type="hidden" name="id" value={goal.id} />}
        <TextField name="name" label="Nome" defaultValue={goal?.name} maxLength={80} />
        <MoneyField name="target" label="Valor-alvo" defaultValue={goal ? centsToInput(goal.target_cents) : undefined} />
        <TextField name="deadline" label="Prazo (opcional)" type="date" defaultValue={goal?.deadline ?? ""} />
        {goal && <CheckField name="active" label="Meta ativa" defaultChecked={goal.active} />}
      </ActionForm>
    </Sheet>
  );
}
