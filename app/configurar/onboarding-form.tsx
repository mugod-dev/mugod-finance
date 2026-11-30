"use client";

import { completeOnboarding } from "@/app/actions/onboarding";
import { ActionForm } from "@/components/action-form";
import { CheckField, MoneyField, TextField } from "@/components/fields";
import { Card, CardTitle } from "@/components/ui";

const ACCOUNTS = ["Inter", "Nubank", "Mercado Pago", ""];
const CARDS = ["Inter", "Nubank", "Mercado Pago", ""];

export function OnboardingForm({ today }: { today: string }) {
  return (
    <ActionForm action={completeOnboarding} submitLabel="Concluir configuração" className="mt-6">
      <Card>
        <CardTitle>Contas e saldo de hoje</CardTitle>
        <div className="flex flex-col gap-5">
          {ACCOUNTS.map((name, i) => (
            <fieldset key={i} className="rounded-xl border border-line p-3">
              <legend className="px-1 text-sm font-medium">{name || "Outra conta"}</legend>
              <CheckField name={`acc_${i}_use`} label="Uso esta conta" defaultChecked={!!name} />
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <TextField name={`acc_${i}_name`} label="Nome" defaultValue={name} maxLength={60} />
                <MoneyField name={`acc_${i}_balance`} label="Saldo atual" hint="Pode ser negativo (ex.: -50,00)." />
                <TextField name={`acc_${i}_date`} label="Saldo em" type="date" defaultValue={today} />
              </div>
              {!name && <input type="hidden" name={`acc_${i}_kind`} value="checking" />}
            </fieldset>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle>Cartões de crédito</CardTitle>
        <p className="mb-4 text-sm text-muted">Fechamento e vencimento estão no app do cartão. Não informe número do cartão nem CVV.</p>
        <div className="flex flex-col gap-5">
          {CARDS.map((name, i) => (
            <fieldset key={i} className="rounded-xl border border-line p-3">
              <legend className="px-1 text-sm font-medium">{name ? `Cartão ${name}` : "Outro cartão"}</legend>
              <CheckField name={`card_${i}_use`} label="Uso este cartão" defaultChecked={!!name} />
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <TextField name={`card_${i}_name`} label="Nome" defaultValue={name} maxLength={60} />
                <MoneyField name={`card_${i}_limit`} label="Limite do banco" />
                <MoneyField name={`card_${i}_personal`} label="Limite pessoal (opcional)" hint="Teto que você quer respeitar." />
                <div className="grid grid-cols-2 gap-3">
                  <TextField name={`card_${i}_closing`} label="Dia do fechamento" type="number" inputMode="numeric" min={1} max={31} />
                  <TextField name={`card_${i}_due`} label="Dia do vencimento" type="number" inputMode="numeric" min={1} max={31} />
                </div>
                <MoneyField name={`card_${i}_open`} label="Fatura atual (aberta) até hoje" hint="Opcional. Parcelas futuras você lança depois como compras parceladas." />
                <MoneyField name={`card_${i}_closed`} label="Fatura já fechada a pagar" hint="Opcional: só se já fechou e ainda não pagou." />
              </div>
            </fieldset>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle>Caixinha</CardTitle>
        <CheckField name="sav_use" label="Tenho uma caixinha/reserva" defaultChecked />
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <TextField name="sav_name" label="Nome" defaultValue="Caixinha" maxLength={60} />
          <MoneyField name="sav_balance" label="Saldo atual" />
          <TextField name="sav_date" label="Saldo em" type="date" defaultValue={today} />
          <TextField name="sav_cdi" label="% do CDI (ao ano)" inputMode="decimal" defaultValue="110" hint="Provisório: 110% do CDI, a confirmar no banco. Nunca é 110% ao mês." />
          <TextField name="sav_rate" label="Taxa anual para projeção (opcional)" inputMode="decimal" placeholder="ex.: 12,5" hint="Só para simular. Bruto, antes de impostos." />
        </div>
        <CheckField name="sav_cdi_confirmed" label="Já confirmei o percentual no banco" className="mt-2" />
      </Card>

      <Card>
        <CardTitle>Metas e provisão</CardTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          <MoneyField name="goal_min" label="Meta mínima de aporte/mês" defaultValue="500,00" />
          <MoneyField name="goal_ideal" label="Meta ideal de aporte/mês" defaultValue="600,00" />
          <MoneyField name="provision" label="Essenciais do mês ainda não lançados" hint="Quanto ainda vai gastar com aluguel, mercado, contas etc. Use 0 se não souber agora." />
        </div>
      </Card>
    </ActionForm>
  );
}
