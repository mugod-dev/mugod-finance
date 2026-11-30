"use server";

import { createClient } from "@/lib/supabase/server";
import { InputError, bool, date, fromDbError, int, money, oneOf, run, str, uuid } from "@/lib/action-core";
import { buildInstallmentPlan } from "@/lib/finance/cards";
import { contributionSuggestion } from "@/lib/finance/planning";
import { computeOverview } from "@/lib/finance/overview";
import { getSnapshot } from "@/lib/data";
import type { ActionResult } from "@/lib/action-types";

const CLASSES = ["essential", "non_essential", "impulsive"] as const;

export async function createIncome(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const amount = money(fd, "amount", { required: true })!;
    const status = oneOf(fd, "status", ["confirmed", "planned"] as const, "confirmed");
    const accountId = uuid(fd, "account_id", { required: true, label: "a conta de destino" })!;
    const supabase = await createClient();
    const { error } = await supabase.from("transactions").insert({
      kind: "income",
      status,
      occurred_on: date(fd, "occurred_on"),
      amount_cents: amount,
      account_id: accountId,
      source_id: uuid(fd, "source_id"),
      category_id: uuid(fd, "category_id"),
      description: str(fd, "description", { max: 200 }),
      client_request_id: uuid(fd, "client_request_id"),
    });
    if (error) return fromDbError(error);
    if (status === "planned") return { ok: true, message: "Receita prevista registrada. Ela não entra no saldo até ser confirmada." };

    const snapshot = await getSnapshot();
    const o = computeOverview(snapshot);
    const s = contributionSuggestion({
      receivedCents: amount,
      contributionBps: snapshot.settings.contribution_bps,
      goalIdealCents: snapshot.settings.goal_ideal_cents,
      netContributionsThisMonthCents: o.netContrib,
      safeCashCents: o.free.safeCashCents, // o saldo já inclui a receita recém-lançada
    });
    const savings = snapshot.accounts.find((a) => a.kind === "savings" && a.active);
    return {
      ok: true,
      message: "Receita registrada.",
      suggestion: { ...s, savingsAccountId: savings?.id ?? null, fromAccountId: accountId },
    };
  });
}

export async function createExpense(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const amount = money(fd, "amount", { required: true })!;
    const method = str(fd, "method", { required: true, label: "onde pagou" })!;
    const classification = oneOf(fd, "classification", CLASSES);
    const occurredOn = date(fd, "occurred_on")!;
    const categoryId = uuid(fd, "category_id");
    const sourceId = uuid(fd, "source_id");
    const description = str(fd, "description", { max: 200 });
    const requestId = uuid(fd, "client_request_id");
    const supabase = await createClient();

    if (method.startsWith("card:")) {
      const cardId = method.slice(5);
      const installments = int(fd, "installments", 1, 48) ?? 1;
      const { data: card, error: cardError } = await supabase.from("cards").select("closing_day, due_day").eq("id", cardId).single();
      if (cardError || !card) throw new InputError("method", "Cartão não encontrado.");
      if (amount < installments) throw new InputError("installments", "Valor pequeno demais para tantas parcelas.");
      const firstCompetence = str(fd, "first_competence");
      const plan = buildInstallmentPlan({
        totalCents: amount,
        installments,
        purchasedOn: occurredOn,
        closingDay: card.closing_day,
        dueDay: card.due_day,
        firstCompetence: firstCompetence && /^\d{4}-\d{2}$/.test(firstCompetence) ? `${firstCompetence}-01` : null,
      });
      const { error } = await supabase.rpc("create_card_purchase", {
        p_card_id: cardId,
        p_purchased_on: occurredOn,
        p_total_cents: amount,
        p_installments: plan,
        p_description: description,
        p_category_id: categoryId,
        p_source_id: sourceId,
        p_classification: classification,
        p_client_request_id: requestId,
        p_allow_closed: bool(fd, "allow_closed"),
      });
      if (error) return fromDbError(error);
      return { ok: true, message: installments > 1 ? `Compra registrada em ${installments}x no cartão.` : "Compra registrada no cartão." };
    }

    const accountId = method.startsWith("acc:") ? method.slice(4) : null;
    if (!accountId) throw new InputError("method", "Escolha a conta ou o cartão.");
    const { error } = await supabase.from("transactions").insert({
      kind: "expense",
      status: oneOf(fd, "status", ["confirmed", "planned"] as const, "confirmed"),
      occurred_on: occurredOn,
      amount_cents: amount,
      account_id: accountId,
      category_id: categoryId,
      source_id: sourceId,
      classification,
      description,
      client_request_id: requestId,
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Despesa registrada." };
  });
}

export async function createTransfer(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const from = uuid(fd, "account_id", { required: true, label: "a conta de origem" })!;
    const to = uuid(fd, "to_account_id", { required: true, label: "a conta de destino" })!;
    if (from === to) throw new InputError("to_account_id", "Origem e destino precisam ser diferentes.");
    const supabase = await createClient();
    const { error } = await supabase.from("transactions").insert({
      kind: "transfer",
      occurred_on: date(fd, "occurred_on"),
      amount_cents: money(fd, "amount", { required: true }),
      account_id: from,
      to_account_id: to,
      goal_id: uuid(fd, "goal_id"),
      description: str(fd, "description", { max: 200 }),
      client_request_id: uuid(fd, "client_request_id"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Transferência registrada (não conta como receita nem despesa)." };
  });
}

/** Aporte e resgate são transferências; rendimento é entrada na caixinha que aumenta patrimônio mas não conta como aporte. */
export async function createSavingsMove(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const move = oneOf(fd, "move", ["deposit", "withdraw", "yield"] as const);
    const savingsId = uuid(fd, "savings_account_id", { required: true, label: "a caixinha" })!;
    const amount = money(fd, "amount", { required: true })!;
    const occurredOn = date(fd, "occurred_on");
    const supabase = await createClient();
    const base = { occurred_on: occurredOn, amount_cents: amount, description: str(fd, "description", { max: 200 }), client_request_id: uuid(fd, "client_request_id") };
    let row;
    if (move === "yield") {
      row = { ...base, kind: "yield", account_id: savingsId, description: base.description ?? "Rendimento efetivo" };
    } else {
      const other = uuid(fd, "other_account_id", { required: true, label: "a conta" })!;
      row =
        move === "deposit"
          ? { ...base, kind: "transfer", account_id: other, to_account_id: savingsId, goal_id: uuid(fd, "goal_id"), description: base.description ?? "Aporte na caixinha" }
          : { ...base, kind: "transfer", account_id: savingsId, to_account_id: other, goal_id: uuid(fd, "goal_id"), description: base.description ?? "Resgate da caixinha" };
    }
    const { error } = await supabase.from("transactions").insert(row);
    if (error) return fromDbError(error);
    return { ok: true, message: move === "yield" ? "Rendimento registrado." : move === "deposit" ? "Aporte registrado." : "Resgate registrado." };
  });
}

export async function updateTransaction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id", { required: true })!;
    const kind = str(fd, "kind", { required: true })!;
    const patch: Record<string, unknown> = {
      occurred_on: date(fd, "occurred_on"),
      amount_cents: money(fd, "amount", { required: true }),
      description: str(fd, "description", { max: 200 }),
    };
    if (kind === "income" || kind === "expense") {
      patch.status = oneOf(fd, "status", ["confirmed", "planned"] as const, "confirmed");
      patch.account_id = uuid(fd, "account_id", { required: true, label: "a conta" });
      patch.category_id = uuid(fd, "category_id");
      patch.source_id = uuid(fd, "source_id");
    }
    if (kind === "expense") patch.classification = oneOf(fd, "classification", CLASSES);
    if (kind === "transfer") {
      patch.account_id = uuid(fd, "account_id", { required: true, label: "a origem" });
      patch.to_account_id = uuid(fd, "to_account_id", { required: true, label: "o destino" });
      if (patch.account_id === patch.to_account_id) throw new InputError("to_account_id", "Origem e destino precisam ser diferentes.");
    }
    if (kind === "card_payment") throw new InputError("amount", "Pagamento de fatura não pode ser editado. Exclua e registre de novo.");
    const supabase = await createClient();
    const { error } = await supabase.from("transactions").update(patch).eq("id", id);
    if (error) return fromDbError(error);
    return { ok: true, message: "Lançamento atualizado. Saldos recalculados." };
  });
}

export async function deleteTransaction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id", { required: true })!;
    const supabase = await createClient();
    const { error } = await supabase.from("transactions").delete().eq("id", id);
    if (error) return fromDbError(error);
    return { ok: true, message: "Lançamento excluído. Saldos recalculados." };
  });
}

export async function confirmPlanned(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id", { required: true })!;
    const supabase = await createClient();
    const { error } = await supabase.from("transactions").update({ status: "confirmed", occurred_on: date(fd, "occurred_on") }).eq("id", id).eq("status", "planned");
    if (error) return fromDbError(error);
    return { ok: true, message: "Lançamento confirmado." };
  });
}

export async function createRefund(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const refundOf = uuid(fd, "refund_of", { required: true })!;
    const supabase = await createClient();
    const { data: original, error: e1 } = await supabase.from("transactions").select("account_id, category_id, source_id, description").eq("id", refundOf).single();
    if (e1 || !original) return { ok: false, message: "Despesa original não encontrada." };
    const { error } = await supabase.from("transactions").insert({
      kind: "refund",
      occurred_on: date(fd, "occurred_on"),
      amount_cents: money(fd, "amount", { required: true }),
      account_id: original.account_id,
      category_id: original.category_id,
      source_id: original.source_id,
      refund_of: refundOf,
      description: `Estorno: ${original.description ?? "despesa"}`.slice(0, 200),
      client_request_id: uuid(fd, "client_request_id"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Estorno registrado." };
  });
}

/** Conciliação manual: informa o saldo real do banco e registra um ajuste explícito pela diferença. */
export async function reconcileAccount(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const accountId = uuid(fd, "account_id", { required: true })!;
    const real = money(fd, "real_balance", { required: true, allowZero: true, allowNegative: true, label: "o saldo real" })!;
    const snapshot = await getSnapshot();
    const current = snapshot.balances.get(accountId);
    if (current === undefined) return { ok: false, message: "Conta não encontrada." };
    const diff = real - current;
    if (diff === 0) return { ok: true, message: "Saldo já confere. Nada a ajustar." };
    const supabase = await createClient();
    const { error } = await supabase.from("transactions").insert({
      kind: "adjustment",
      direction: diff > 0 ? 1 : -1,
      amount_cents: Math.abs(diff),
      occurred_on: snapshot.today,
      account_id: accountId,
      description: str(fd, "description", { max: 200 }) ?? "Ajuste de conciliação",
      client_request_id: uuid(fd, "client_request_id"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Ajuste registrado. Saldo conciliado." };
  });
}
