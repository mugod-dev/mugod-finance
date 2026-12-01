"use server";

import { createClient } from "@/lib/supabase/server";
import { InputError, bool, date, fromDbError, int, money, oneOf, run, str, uuid } from "@/lib/action-core";
import { buildInstallmentPlan, invoiceDates } from "@/lib/finance/cards";
import type { ActionResult } from "@/lib/action-types";

export async function payInvoice(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("pay_invoice", {
      p_invoice_id: uuid(fd, "invoice_id", { required: true }),
      p_account_id: uuid(fd, "account_id", { required: true, label: "a conta que pagou" }),
      p_amount_cents: money(fd, "amount", { required: true }),
      p_paid_on: date(fd, "paid_on"),
      p_client_request_id: uuid(fd, "client_request_id"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Pagamento registrado: saiu do caixa e reduziu a dívida (não é nova despesa)." };
  });
}

export async function addCardAdjustment(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const kind = oneOf(fd, "kind", ["refund", "credit", "interest", "fee"] as const);
    const purchaseId = uuid(fd, "purchase_id");
    if (kind === "refund" && !purchaseId) throw new InputError("purchase_id", "Escolha a compra estornada.");
    const supabase = await createClient();
    const { error } = await supabase.rpc("add_card_adjustment", {
      p_invoice_id: uuid(fd, "invoice_id", { required: true, label: "a fatura" }),
      p_kind: kind,
      p_amount_cents: money(fd, "amount", { required: true }),
      p_occurred_on: date(fd, "occurred_on"),
      p_purchase_id: kind === "refund" ? purchaseId : null,
      p_description: str(fd, "description", { max: 200 }),
      p_client_request_id: uuid(fd, "client_request_id"),
      p_allow_closed: bool(fd, "allow_closed"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Lançamento na fatura registrado." };
  });
}

export async function deleteCardPurchase(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("delete_card_purchase", {
      p_purchase_id: uuid(fd, "id", { required: true }),
      p_allow_closed: bool(fd, "allow_closed"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Compra e parcelas excluídas." };
  });
}

export async function deleteCardAdjustment(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.from("card_adjustments").delete().eq("id", uuid(fd, "id", { required: true })!);
    if (error) return fromDbError(error);
    return { ok: true, message: "Lançamento da fatura excluído." };
  });
}

export async function moveInstallment(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const month = str(fd, "competence", { required: true, label: "o mês da fatura" })!;
    if (!/^\d{4}-\d{2}$/.test(month)) throw new InputError("competence", "Mês inválido.");
    const cardId = uuid(fd, "card_id", { required: true })!;
    const supabase = await createClient();
    const { data: card } = await supabase.from("cards").select("closing_day, due_day").eq("id", cardId).single();
    if (!card) return { ok: false, message: "Cartão não encontrado." };
    const dates = invoiceDates(`${month}-01`, card.closing_day, card.due_day);
    const { error } = await supabase.rpc("move_installment", {
      p_installment_id: uuid(fd, "installment_id", { required: true }),
      p_competence: dates.competence,
      p_closing_date: dates.closing_date,
      p_due_date: dates.due_date,
      p_allow_closed: bool(fd, "allow_closed"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Parcela movida para a fatura escolhida." };
  });
}

export async function saveCard(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id");
    const row = {
      name: str(fd, "name", { required: true, max: 60, label: "o nome" }),
      limit_cents: money(fd, "limit", { required: true, allowZero: true, label: "o limite" }),
      personal_limit_cents: money(fd, "personal_limit", { allowZero: true }),
      limit_adjustment_cents: money(fd, "limit_adjustment", { allowZero: true, allowNegative: true }) ?? 0,
      closing_day: int(fd, "closing_day", 1, 31, { required: true, label: "o fechamento" }),
      due_day: int(fd, "due_day", 1, 31, { required: true, label: "o vencimento" }),
      active: id ? bool(fd, "active") : true,
    };
    const supabase = await createClient();
    const { error } = id ? await supabase.from("cards").update(row).eq("id", id) : await supabase.from("cards").insert(row);
    if (error) return fromDbError(error);
    return { ok: true, message: id ? "Cartão atualizado. Faturas já criadas mantêm suas datas." : "Cartão criado." };
  });
}

export async function updateCardPurchase(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id", { required: true })!;
    const amount = money(fd, "amount", { required: true })!;
    const installments = int(fd, "installments", 1, 48, { required: true, label: "as parcelas" })!;
    if (amount < installments) throw new InputError("installments", "Valor pequeno demais para tantas parcelas.");
    const purchasedOn = date(fd, "purchased_on")!;
    const supabase = await createClient();
    const { data: p } = await supabase.from("card_purchases").select("card_id, cards(closing_day, due_day)").eq("id", id).single();
    const card = (p as unknown as { cards: { closing_day: number; due_day: number } } | null)?.cards;
    if (!card) return { ok: false, message: "Compra não encontrada." };
    const first = str(fd, "first_competence");
    const plan = buildInstallmentPlan({
      totalCents: amount,
      installments,
      purchasedOn,
      closingDay: card.closing_day,
      dueDay: card.due_day,
      firstCompetence: first && /^\d{4}-\d{2}$/.test(first) ? `${first}-01` : null,
    });
    const { error } = await supabase.rpc("update_card_purchase", {
      p_purchase_id: id,
      p_purchased_on: purchasedOn,
      p_total_cents: amount,
      p_installments: plan,
      p_allow_closed: bool(fd, "allow_closed"),
    });
    if (error) return fromDbError(error);
    return { ok: true, message: "Compra corrigida. Parcelas e faturas recalculadas." };
  });
}
