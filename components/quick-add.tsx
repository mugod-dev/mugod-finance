"use client";

import { cardLabel } from "@/lib/labels";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createExpense, createIncome, createSavingsMove, createTransfer } from "@/app/actions/money";
import type { FormOptions } from "@/lib/form-options";
import { CLASS_LABEL } from "@/lib/form-options";
import { centsToInput, formatMoney } from "@/lib/finance/money";
import { ActionForm } from "./action-form";
import { CheckField, MoneyField, Segmented, SelectField, TextField } from "./fields";
import { Sheet } from "./sheet";

export type QuickTab = "income" | "expense" | "transfer" | "savings";
const QuickAddContext = createContext<(tab?: QuickTab) => void>(() => {});
export const useQuickAdd = () => useContext(QuickAddContext);

export function QuickAddProvider({ options, children }: { options: FormOptions; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<QuickTab>("expense");
  const openWith = (t: QuickTab = "expense") => {
    setTab(t);
    setOpen(true);
  };
  return (
    <QuickAddContext.Provider value={openWith}>
      {children}
      <Sheet open={open} onOpenChange={setOpen} title="Adicionar">
        <div className="mb-4">
          <Segmented
            label="Tipo de lançamento"
            value={tab}
            onChange={setTab}
            options={[
              { value: "income", label: "Receita" },
              { value: "expense", label: "Gasto" },
              { value: "transfer", label: "Transferir" },
              { value: "savings", label: "Caixinha" },
            ]}
          />
        </div>
        {tab === "income" && <IncomeForm options={options} />}
        {tab === "expense" && <ExpenseForm options={options} onDone={() => setOpen(false)} />}
        {tab === "transfer" && <TransferForm options={options} onDone={() => setOpen(false)} />}
        {tab === "savings" && <SavingsForm options={options} onDone={() => setOpen(false)} />}
      </Sheet>
    </QuickAddContext.Provider>
  );
}

const liquid = (o: FormOptions) => o.accounts.filter((a) => a.kind === "checking" || a.kind === "cash");
const savingsAccounts = (o: FormOptions) => o.accounts.filter((a) => a.kind === "savings");

export function IncomeForm({ options }: { options: FormOptions }) {
  const [status, setStatus] = useState<"confirmed" | "planned">("confirmed");
  return (
    <ActionForm
      action={createIncome}
      submitLabel={status === "planned" ? "Registrar receita prevista" : "Registrar receita"}
      renderAfter={(state) =>
        state.ok && state.suggestion ? <SuggestionCard suggestion={state.suggestion} options={options} /> : null
      }
    >
      <Segmented label="Situação" name="status" value={status} onChange={setStatus} options={[{ value: "confirmed", label: "Recebi" }, { value: "planned", label: "Vou receber" }]} />
      <MoneyField name="amount" label="Valor" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="source_id" label="Fonte" defaultValue={options.sources[0]?.id}>
          <option value="">Sem fonte</option>
          {options.sources.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </SelectField>
        <SelectField name="account_id" label="Conta de destino" defaultValue={liquid(options)[0]?.id}>
          {options.accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </SelectField>
      </div>
      <TextField name="occurred_on" label="Data" type="date" defaultValue={options.today} />
      <TextField name="description" label="Descrição (opcional)" maxLength={200} />
    </ActionForm>
  );
}

function SuggestionCard({ suggestion, options }: { suggestion: NonNullable<import("@/lib/action-types").ActionResult["suggestion"]>; options: FormOptions }) {
  const savings = savingsAccounts(options);
  if (suggestion.suggestedCents <= 0) {
    return (
      <div className="mt-3 rounded-xl border border-line p-3 text-sm">
        <p className="font-medium">Sugestão de aporte: R$ 0,00</p>
        <p className="mt-1 text-muted">
          {suggestion.idealRemainingCents === 0
            ? "A meta ideal do mês já foi atingida."
            : `O caixa seguro (${formatMoney(suggestion.safeCashCents)}) não comporta aporte agora: primeiro as obrigações e os essenciais.`}
        </p>
      </div>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-pos/40 p-3 text-sm">
      <p className="font-medium">Sugestão de aporte: {formatMoney(suggestion.suggestedCents)}</p>
      <p className="mt-1 text-muted">
        Menor valor entre 20% do recebido ({formatMoney(suggestion.byPercentCents)}), o que falta da meta ideal ({formatMoney(suggestion.idealRemainingCents)}) e o caixa seguro ({formatMoney(suggestion.safeCashCents)}).
        O app não move dinheiro: faça a transferência no banco e depois confirme aqui.
      </p>
      {suggestion.savingsAccountId && savings.length > 0 && (
        <ActionForm action={createSavingsMove} submitLabel="Já transferi no banco: registrar aporte" submitVariant="secondary" compact className="mt-3">
          <input type="hidden" name="move" value="deposit" />
          <input type="hidden" name="savings_account_id" value={suggestion.savingsAccountId} />
          <input type="hidden" name="other_account_id" value={suggestion.fromAccountId} />
          <input type="hidden" name="occurred_on" value={options.today} />
          <MoneyField name="amount" label="Valor transferido" defaultValue={centsToInput(suggestion.suggestedCents)} id="suggest-amount" />
        </ActionForm>
      )}
    </div>
  );
}

export function ExpenseForm({ options, onDone, defaults }: { options: FormOptions; onDone?: () => void; defaults?: { description?: string; amount?: string } }) {
  const [method, setMethod] = useState(() => (liquid(options)[0] ? `acc:${liquid(options)[0].id}` : options.cards[0] ? `card:${options.cards[0].id}` : ""));
  const [classification, setClassification] = useState<"essential" | "non_essential" | "impulsive">(options.categories[0]?.default_classification ?? "non_essential");
  const isCard = method.startsWith("card:");
  return (
    <ActionForm action={createExpense} submitLabel={isCard ? "Registrar compra no cartão" : "Registrar gasto"} onSuccess={() => onDone?.()}>
      <MoneyField name="amount" label={isCard ? "Valor total da compra" : "Valor"} autoFocus defaultValue={defaults?.amount} />
      <SelectField name="method" label="Pagou com" value={method} onChange={(e) => setMethod(e.target.value)}>
        <optgroup label="Contas (sai do caixa agora)">
          {options.accounts.map((a) => (
            <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>
          ))}
        </optgroup>
        {options.cards.length > 0 && (
          <optgroup label="Cartões (vira fatura)">
            {options.cards.map((c) => (
              <option key={c.id} value={`card:${c.id}`}>{cardLabel(c.name)}</option>
            ))}
          </optgroup>
        )}
      </SelectField>
      {isCard && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="installments" label="Parcelas" type="number" inputMode="numeric" min={1} max={48} defaultValue={1} hint="Os centavos que sobram vão nas primeiras parcelas." />
          <TextField name="first_competence" label="Fatura da 1ª parcela (opcional)" type="month" hint="Deixe vazio para calcular pelo fechamento." />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="category_id"
          label="Categoria"
          onChange={(e) => {
            const c = options.categories.find((x) => x.id === e.target.value);
            if (c) setClassification(c.default_classification);
          }}
        >
          {options.categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </SelectField>
        <SelectField name="classification" label="Classificação" value={classification} onChange={(e) => setClassification(e.target.value as typeof classification)}>
          {Object.entries(CLASS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </SelectField>
      </div>
      <TextField name="occurred_on" label={isCard ? "Data da compra" : "Data"} type="date" defaultValue={options.today} />
      <TextField name="description" label="Descrição (opcional)" maxLength={200} defaultValue={defaults?.description} />
      <SelectField name="source_id" label="Custo profissional de (opcional)" hint="Atribui o gasto a uma fonte de renda para calcular o resultado líquido dela.">
        <option value="">Não é custo de trabalho</option>
        {options.sources.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </SelectField>
      {!isCard && <CheckField name="status" value="planned" label="Ainda não paguei (despesa prevista)" hint="Prevista não sai do saldo; entra nas obrigações do dinheiro livre." />}
    </ActionForm>
  );
}

function TransferForm({ options, onDone }: { options: FormOptions; onDone: () => void }) {
  return (
    <ActionForm action={createTransfer} submitLabel="Registrar transferência" onSuccess={onDone}>
      <p className="text-sm text-muted">Entre contas suas. Não conta como receita nem despesa.</p>
      <MoneyField name="amount" label="Valor" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="account_id" label="De" defaultValue={options.accounts[0]?.id}>
          {options.accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </SelectField>
        <SelectField name="to_account_id" label="Para" defaultValue={options.accounts[1]?.id}>
          {options.accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </SelectField>
      </div>
      <TextField name="occurred_on" label="Data" type="date" defaultValue={options.today} />
      <TextField name="description" label="Descrição (opcional)" maxLength={200} />
    </ActionForm>
  );
}

export function SavingsForm({ options, onDone, savingsAccountId }: { options: FormOptions; onDone?: () => void; savingsAccountId?: string }) {
  const [move, setMove] = useState<"deposit" | "withdraw" | "yield">("deposit");
  const sav = savingsAccounts(options);
  if (sav.length === 0) return <p className="text-sm text-muted">Crie uma conta do tipo Caixinha em Contas para registrar aportes.</p>;
  return (
    <ActionForm action={createSavingsMove} submitLabel={{ deposit: "Registrar aporte", withdraw: "Registrar resgate", yield: "Registrar rendimento" }[move]} onSuccess={() => onDone?.()}>
      <Segmented label="Movimento" name="move" value={move} onChange={setMove} options={[{ value: "deposit", label: "Aporte" }, { value: "withdraw", label: "Resgate" }, { value: "yield", label: "Rendimento" }]} />
      <p className="text-sm text-muted">
        {move === "yield"
          ? "Rendimento efetivo informado pelo banco: aumenta o patrimônio, mas não conta como aporte da meta."
          : "Registre depois de fazer a transferência de verdade no banco."}
      </p>
      <MoneyField name="amount" label="Valor" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="savings_account_id" label="Caixinha" defaultValue={savingsAccountId ?? sav[0].id}>
          {sav.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </SelectField>
        {move !== "yield" && (
          <SelectField name="other_account_id" label={move === "deposit" ? "Saiu de" : "Foi para"} defaultValue={liquid(options)[0]?.id}>
            {liquid(options).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </SelectField>
        )}
      </div>
      {move !== "yield" && options.goals.length > 0 && (
        <SelectField name="goal_id" label="Vincular a uma meta (opcional)">
          <option value="">Só meta mensal</option>
          {options.goals.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </SelectField>
      )}
      <TextField name="occurred_on" label="Data" type="date" defaultValue={options.today} />
    </ActionForm>
  );
}
