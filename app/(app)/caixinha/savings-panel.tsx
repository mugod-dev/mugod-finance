"use client";

import { saveSavingsConfig } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { CheckField, TextField } from "@/components/fields";
import { SavingsForm } from "@/components/quick-add";
import { Card, CardTitle } from "@/components/ui";
import type { SavingsConfig } from "@/lib/db-types";
import type { FormOptions } from "@/lib/form-options";

export function SavingsPanel({ options, accountId, config }: { options: FormOptions; accountId: string; config: SavingsConfig | null }) {
  return (
    <Card>
      <CardTitle>Registrar movimento</CardTitle>
      <SavingsForm options={options} savingsAccountId={accountId} />
      <details className="mt-5">
        <summary className="min-h-11 cursor-pointer content-center text-sm text-info">Condições da caixinha</summary>
        <ActionForm action={saveSavingsConfig} submitLabel="Salvar condições" className="mt-2">
          <input type="hidden" name="account_id" value={accountId} />
          <TextField name="cdi_percent" label="% do CDI (ao ano)" inputMode="decimal" defaultValue={config?.cdi_percent != null ? String(config.cdi_percent).replace(".", ",") : ""} id={`cdi-${accountId}`} />
          <CheckField name="cdi_confirmed" label="Confirmei no app do banco" defaultChecked={config?.cdi_confirmed} />
          <TextField
            name="scenario_rate"
            label="Taxa anual para projeção (%)"
            inputMode="decimal"
            placeholder="ex.: 12,5"
            defaultValue={config?.scenario_annual_rate_bps ? String(config.scenario_annual_rate_bps / 100).replace(".", ",") : ""}
            hint="Você informa a hipótese. Bruta, antes de impostos."
            id={`rate-${accountId}`}
          />
        </ActionForm>
      </details>
    </Card>
  );
}
