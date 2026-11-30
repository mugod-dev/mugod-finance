"use client";

import { copyBudgets, saveBudget } from "@/app/actions/settings";
import { ActionForm, InlineSubmit } from "@/components/action-form";
import { centsToInput } from "@/lib/finance/money";

export function BudgetRow({ categoryId, month, limit, label }: { categoryId: string; month: string; limit?: number; label: string }) {
  return (
    <ActionForm action={saveBudget} hideSubmit compact className="w-56">
      <input type="hidden" name="category_id" value={categoryId} />
      <input type="hidden" name="competence" value={month} />
      <div className="flex gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted" aria-hidden>R$</span>
          <input name="limit" inputMode="decimal" placeholder="Sem limite" defaultValue={limit ? centsToInput(limit) : ""} aria-label={`Limite de ${label}`} className="tabular min-h-11 w-full rounded-xl border border-line bg-bg pr-2 pl-9 text-base" />
        </div>
        <InlineSubmit>OK</InlineSubmit>
      </div>
    </ActionForm>
  );
}

export function CopyBudgets({ from, to }: { from: string; to: string }) {
  return (
    <ActionForm action={copyBudgets} submitLabel="Copiar do mês anterior" submitVariant="ghost" compact>
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
    </ActionForm>
  );
}
