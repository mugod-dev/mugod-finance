import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSnapshot } from "../data";
import { buildInstallmentPlan, currentOpenCompetence, invoiceOutstanding } from "../finance/cards";
import { formatDate } from "../finance/dates";
import { formatMoney } from "../finance/money";
import { answer } from "../finance/assistant";
import { computeOverview } from "../finance/overview";
import { CLASS_LABEL } from "../form-options";
import { HELP_TEXT, parseMessage, type Catalog } from "./parse";

/** UUID determinístico por mensagem: se o Telegram reenviar a mesma mensagem, nada é duplicado. */
function requestId(chatId: number, messageId: number): string {
  const h = createHash("sha1").update(`mugod-tg:${chatId}:${messageId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h.slice(16, 17), 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function remember(admin: SupabaseClient, userId: string, table: "transactions" | "card_purchases", id: string) {
  await admin.from("notifications").insert({ user_id: userId, kind: "telegram", ref_key: `${table}:${id}` });
}

async function freeMoneyLine(admin: SupabaseClient, userId: string) {
  const s = await loadSnapshot(admin, { id: userId, email: null });
  if (!s) return "";
  const o = computeOverview(s);
  return `\nDinheiro livre: ${formatMoney(o.free.freeMoneyCents)} (${formatMoney(o.free.dailyBudgetCents)}/dia)`;
}

/** Processa uma mensagem de texto e devolve a resposta a enviar. */
export async function handleMessage(admin: SupabaseClient, chatId: number, messageId: number, text: string): Promise<string> {
  const first = parseMessage(text, { accounts: [], cards: [], categories: [], sources: [] }, "2000-01-01");

  if (first.type === "link") {
    const { data, error } = await admin
      .from("settings")
      .update({ telegram_chat_id: chatId, telegram_link_code: null, telegram_link_expires_at: null })
      .eq("telegram_link_code", first.code)
      .gt("telegram_link_expires_at", new Date().toISOString())
      .select("user_id");
    if (error?.code === "23505") return "Este chat já está conectado a outra conta. Desconecte lá primeiro.";
    if (error || !data?.length) return "Código inválido ou vencido. No app, vá em Configurações → Telegram e gere um novo.";
    return `✅ Telegram conectado ao Mugod Finance!\n\n${HELP_TEXT}`;
  }

  const { data: owner } = await admin.from("settings").select("user_id").eq("telegram_chat_id", chatId).maybeSingle();
  if (!owner) return "Este chat não está conectado. No app: Configurações → Telegram → Conectar.";
  const userId = owner.user_id as string;

  const s = await loadSnapshot(admin, { id: userId, email: null });
  if (!s) return "Conclua a configuração inicial no app antes de usar o robô.";

  const catalog: Catalog = {
    accounts: s.accounts.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, kind: a.kind })),
    cards: s.cards.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name })),
    categories: s.categories.filter((c) => c.active && c.kind === "expense"),
    sources: s.sources.filter((x) => x.active),
  };
  const intent = parseMessage(text, catalog, s.today);
  const reqId = requestId(chatId, messageId);
  const acc = (id: string) => s.accounts.find((a) => a.id === id)?.name ?? "conta";
  const cat = (id: string | null) => (id ? s.categories.find((c) => c.id === id)?.name : null) ?? "sem categoria";
  const dateNote = (d: string) => (d === s.today ? "" : ` em ${formatDate(d)}`);
  const duplicate = "Essa mensagem já tinha sido registrada.";

  switch (intent.type) {
    case "link":
      return "Este chat já está conectado.";
    case "statement": {
      const items = [
        ...s.transactions.map((t) => ({
          date: t.occurred_on,
          text: `${t.description || t.kind}`,
          cents: t.kind === "income" || t.kind === "refund" || t.kind === "yield" ? t.amount_cents : t.kind === "transfer" ? 0 : -t.amount_cents,
          planned: t.status === "planned",
          created: t.id,
        })),
        ...s.purchases.map((p) => ({ date: p.purchased_on, text: `💳 ${p.description || "Compra no cartão"}${p.installments_count > 1 ? ` (${p.installments_count}x)` : ""}`, cents: -p.total_cents, planned: false, created: p.id })),
      ]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 10);
      if (!items.length) return "Nenhum lançamento ainda.";
      return ["Últimos lançamentos:", ...items.map((i) => `${formatDate(i.date).slice(0, 5)} ${i.cents === 0 ? "↔" : i.cents > 0 ? "+" : "−"}${formatMoney(Math.abs(i.cents)).replace("R$\u00a0", "")} ${i.text.slice(0, 40)}${i.planned ? " (previsto)" : ""}`)].join("\n");
    }
    case "pay_invoice": {
      const card = s.cards.find((c) => c.id === intent.cardId)!;
      const open = currentOpenCompetence(s.today, card.closing_day);
      const candidates = s.invoices
        .filter((i) => i.card_id === card.id && invoiceOutstanding(i) > 0)
        .sort((a, b) => a.competence.localeCompare(b.competence));
      const target = candidates.find((i) => i.competence < open || i.closing_date <= s.today) ?? candidates.find((i) => i.competence === open) ?? null;
      if (!target) return `A fatura do cartão ${card.name} não tem nada em aberto. 🎉`;
      const outstanding = invoiceOutstanding(target);
      const amount = intent.amountCents ?? outstanding;
      if (amount > outstanding) return `A fatura de ${formatDate(target.due_date)} tem só ${formatMoney(outstanding)} em aberto. Mande o valor certo ou só “paguei a fatura do ${card.name}”.`;
      const { error } = await admin.rpc("pay_invoice_for", {
        p_uid: userId,
        p_invoice_id: target.invoice_id,
        p_account_id: intent.accountId,
        p_amount_cents: amount,
        p_paid_on: intent.date,
        p_client_request_id: reqId,
      });
      if (error?.code === "23505") return duplicate;
      if (error) return `Não consegui registrar: ${error.message}`;
      const { data: tx } = await admin.from("transactions").select("id").eq("user_id", userId).eq("client_request_id", reqId).maybeSingle();
      if (tx) await remember(admin, userId, "transactions", tx.id);
      const left = outstanding - amount;
      return `✅ Pagamento de ${formatMoney(amount)} da fatura ${card.name} (vence ${formatDate(target.due_date)}) saindo de ${acc(intent.accountId)}.\n${left > 0 ? `Ainda falta ${formatMoney(left)} nessa fatura.` : "Fatura quitada."} Pagamento não conta como novo gasto.${await freeMoneyLine(admin, userId)}`;
    }
    case "transfer": {
      const { data, error } = await admin
        .from("transactions")
        .insert({
          user_id: userId,
          kind: "transfer",
          occurred_on: intent.date,
          amount_cents: intent.amountCents,
          account_id: intent.fromId,
          to_account_id: intent.toId,
          description: intent.description,
          client_request_id: reqId,
        })
        .select("id")
        .single();
      if (error?.code === "23505") return duplicate;
      if (error) return `Não consegui registrar: ${error.message}`;
      await remember(admin, userId, "transactions", data.id);
      return `↔️ Transferência de ${formatMoney(intent.amountCents)}: ${acc(intent.fromId)} → ${acc(intent.toId)}${dateNote(intent.date)}\nNão conta como receita nem gasto.`;
    }
    case "help":
      return HELP_TEXT;
    case "unknown":
      return `Não entendi: ${intent.reason}\nMande "ajuda" para ver exemplos.`;
    case "question":
      return answer(intent.text, s, computeOverview(s));
    case "undo": {
      const { data: last } = await admin
        .from("notifications")
        .select("id, ref_key")
        .eq("user_id", userId)
        .eq("kind", "telegram")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!last) return "Não há nada registrado pelo Telegram para desfazer.";
      const [table, id] = String(last.ref_key).split(":");
      if (table === "card_purchases") {
        const { data: closed } = await admin
          .from("installments")
          .select("invoices!inner(closing_date)")
          .eq("purchase_id", id)
          .eq("user_id", userId)
          .lte("invoices.closing_date", s.today);
        if (closed?.length) return "Essa compra já está numa fatura fechada. Apague pelo app, na página do cartão.";
      }
      const { error } = await admin.from(table).delete().eq("id", id).eq("user_id", userId);
      await admin.from("notifications").delete().eq("id", last.id);
      if (error) return "Não consegui desfazer. Apague pelo app.";
      return `↩️ Último lançamento desfeito.${await freeMoneyLine(admin, userId)}`;
    }
    case "expense": {
      const { data, error } = await admin
        .from("transactions")
        .insert({
          user_id: userId,
          kind: "expense",
          occurred_on: intent.date,
          amount_cents: intent.amountCents,
          account_id: intent.accountId,
          category_id: intent.categoryId,
          classification: intent.classification,
          description: intent.description,
          client_request_id: reqId,
        })
        .select("id")
        .single();
      if (error?.code === "23505") return duplicate;
      if (error) return `Não consegui registrar: ${error.message}`;
      await remember(admin, userId, "transactions", data.id);
      return `✅ Gasto de ${formatMoney(intent.amountCents)}${dateNote(intent.date)}\n${cat(intent.categoryId)} · ${CLASS_LABEL[intent.classification]} · ${acc(intent.accountId)}${await freeMoneyLine(admin, userId)}`;
    }
    case "card_purchase": {
      const card = s.cards.find((c) => c.id === intent.cardId)!;
      const plan = buildInstallmentPlan({ totalCents: intent.amountCents, installments: intent.installments, purchasedOn: intent.date, closingDay: card.closing_day, dueDay: card.due_day });
      const { data, error } = await admin.rpc("create_card_purchase_for", {
        p_uid: userId,
        p_card_id: card.id,
        p_purchased_on: intent.date,
        p_total_cents: intent.amountCents,
        p_installments: plan,
        p_description: intent.description,
        p_category_id: intent.categoryId,
        p_source_id: null,
        p_classification: intent.classification,
        p_client_request_id: reqId,
        p_allow_closed: false,
      });
      if (error) return `Não consegui registrar: ${error.message}`;
      await remember(admin, userId, "card_purchases", data as string);
      const parcel = intent.installments > 1 ? ` em ${intent.installments}x de ${formatMoney(plan[0].amount_cents)}` : "";
      return `💳 Compra de ${formatMoney(intent.amountCents)}${parcel} no cartão ${card.name}${dateNote(intent.date)}\n${cat(intent.categoryId)} · 1ª parcela na fatura que vence ${formatDate(plan[0].due_date)}${await freeMoneyLine(admin, userId)}`;
    }
    case "income": {
      const { data, error } = await admin
        .from("transactions")
        .insert({
          user_id: userId,
          kind: "income",
          occurred_on: intent.date,
          amount_cents: intent.amountCents,
          account_id: intent.accountId,
          source_id: intent.sourceId,
          description: intent.description,
          client_request_id: reqId,
        })
        .select("id")
        .single();
      if (error?.code === "23505") return duplicate;
      if (error) return `Não consegui registrar: ${error.message}`;
      await remember(admin, userId, "transactions", data.id);
      const src = intent.sourceId ? s.sources.find((x) => x.id === intent.sourceId)?.name : null;
      return `💰 Receita de ${formatMoney(intent.amountCents)}${dateNote(intent.date)} em ${acc(intent.accountId)}${src ? ` · ${src}` : " · sem fonte"}${await freeMoneyLine(admin, userId)}`;
    }
    case "deposit":
    case "withdraw": {
      const deposit = intent.type === "deposit";
      const { data, error } = await admin
        .from("transactions")
        .insert({
          user_id: userId,
          kind: "transfer",
          occurred_on: intent.date,
          amount_cents: intent.amountCents,
          account_id: deposit ? intent.accountId : intent.savingsId,
          to_account_id: deposit ? intent.savingsId : intent.accountId,
          description: deposit ? "Aporte na caixinha (Telegram)" : "Resgate da caixinha (Telegram)",
          client_request_id: reqId,
        })
        .select("id")
        .single();
      if (error?.code === "23505") return duplicate;
      if (error) return `Não consegui registrar: ${error.message}`;
      await remember(admin, userId, "transactions", data.id);
      const after = await loadSnapshot(admin, { id: userId, email: null });
      const net = after ? computeOverview(after).netContrib : 0;
      return `${deposit ? "🐷 Aporte" : "↩️ Resgate"} de ${formatMoney(intent.amountCents)} ${deposit ? "de" : "para"} ${acc(intent.accountId)}\nAportes líquidos no mês: ${formatMoney(net)} (mínima ${formatMoney(s.settings.goal_min_cents)})`;
    }
  }
}
