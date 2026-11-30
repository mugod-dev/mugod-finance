"use server";

import { createClient } from "@/lib/supabase/server";
import { InputError, bool, date, fromDbError, int, money, oneOf, run, str, uuid } from "@/lib/action-core";
import { todayISO, weekStart } from "@/lib/finance/dates";
import { buildInstallmentPlan } from "@/lib/finance/cards";
import { setTheme } from "./auth";
import type { ActionResult } from "@/lib/action-types";
import { redirect } from "next/navigation";

const CLASSES = ["essential", "non_essential", "impulsive"] as const;

export async function saveAccount(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id");
    const row = {
      name: str(fd, "name", { required: true, max: 60, label: "o nome" }),
      kind: oneOf(fd, "kind", ["checking", "cash", "savings", "investment"] as const),
      opening_balance_cents: money(fd, "opening_balance", { required: true, allowZero: true, allowNegative: true, label: "o saldo inicial" }),
      opening_date: date(fd, "opening_date"),
      active: id ? bool(fd, "active") : true,
    };
    const supabase = await createClient();
    if (id) {
      const { error } = await supabase.from("accounts").update(row).eq("id", id);
      if (error) return fromDbError(error);
      return { ok: true, message: "Conta atualizada." };
    }
    const { data, error } = await supabase.from("accounts").insert(row).select("id").single();
    if (error) return fromDbError(error);
    if (row.kind === "savings") await supabase.from("savings_config").insert({ account_id: data.id });
    return { ok: true, message: "Conta criada." };
  });
}

export async function saveSavingsConfig(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const accountId = uuid(fd, "account_id", { required: true })!;
    const cdi = str(fd, "cdi_percent");
    const cdiNumber = cdi ? Number(cdi.replace(",", ".")) : null;
    if (cdiNumber !== null && (!Number.isFinite(cdiNumber) || cdiNumber <= 0 || cdiNumber > 1000)) throw new InputError("cdi_percent", "Use o percentual do CDI, ex.: 110.");
    const rate = str(fd, "scenario_rate");
    const rateNumber = rate ? Number(rate.replace(",", ".")) : null;
    if (rateNumber !== null && (!Number.isFinite(rateNumber) || rateNumber <= 0 || rateNumber > 100)) throw new InputError("scenario_rate", "Use a taxa anual, ex.: 12,5.");
    const supabase = await createClient();
    const { error } = await supabase.from("savings_config").upsert(
      {
        account_id: accountId,
        cdi_percent: cdiNumber,
        cdi_confirmed: bool(fd, "cdi_confirmed"),
        scenario_annual_rate_bps: rateNumber === null ? null : Math.round(rateNumber * 100),
      },
      { onConflict: "account_id" },
    );
    if (error) return fromDbError(error);
    return { ok: true, message: "Condições da caixinha salvas." };
  });
}

export async function savePreferences(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const goalMin = money(fd, "goal_min", { required: true, allowZero: true, label: "a meta mínima" })!;
    const goalIdeal = money(fd, "goal_ideal", { required: true, allowZero: true, label: "a meta ideal" })!;
    if (goalIdeal < goalMin) throw new InputError("goal_ideal", "A meta ideal precisa ser maior ou igual à mínima.");
    const pct = str(fd, "contribution_pct", { required: true, label: "o percentual" })!;
    const pctNumber = Number(pct.replace(",", "."));
    if (!Number.isFinite(pctNumber) || pctNumber < 0 || pctNumber > 100) throw new InputError("contribution_pct", "Use de 0 a 100.");
    const horizon = str(fd, "horizon_days");
    const theme = oneOf(fd, "theme", ["dark", "light"] as const, "dark");
    const supabase = await createClient();
    const { error } = await supabase
      .from("settings")
      .update({
        goal_min_cents: goalMin,
        goal_ideal_cents: goalIdeal,
        goal_paused: bool(fd, "goal_paused"),
        contribution_bps: Math.round(pctNumber * 100),
        horizon_days: horizon ? int(fd, "horizon_days", 1, 365) : null,
        essential_provision_cents: money(fd, "provision", { required: true, allowZero: true, label: "a provisão" }),
        impulse_wait_hours: int(fd, "impulse_wait_hours", 1, 720, { required: true, label: "as horas de espera" }),
        strict_mode: bool(fd, "strict_mode"),
        theme,
      })
      .not("user_id", "is", null);
    if (error) return fromDbError(error);
    await setTheme(theme);
    return { ok: true, message: "Preferências salvas." };
  });
}

export async function saveCategory(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id");
    const row = {
      name: str(fd, "name", { required: true, max: 60, label: "o nome" }),
      default_classification: oneOf(fd, "default_classification", CLASSES),
      is_professional: bool(fd, "is_professional"),
      active: id ? bool(fd, "active") : true,
    };
    const supabase = await createClient();
    const { error } = id ? await supabase.from("categories").update(row).eq("id", id) : await supabase.from("categories").insert(row);
    if (error) return fromDbError(error);
    return { ok: true, message: "Categoria salva." };
  });
}

export async function saveSource(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id");
    const color = str(fd, "color") ?? "#35D49A";
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new InputError("color", "Cor inválida.");
    const row = {
      name: str(fd, "name", { required: true, max: 60, label: "o nome" }),
      color,
      monthly_target_cents: money(fd, "monthly_target"),
      active: id ? bool(fd, "active") : true,
    };
    const supabase = await createClient();
    const { error } = id ? await supabase.from("income_sources").update(row).eq("id", id) : await supabase.from("income_sources").insert(row);
    if (error) return fromDbError(error);
    return { ok: true, message: "Fonte salva." };
  });
}

export async function saveBudget(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const month = str(fd, "competence", { required: true, label: "o mês" })!;
    if (!/^\d{4}-\d{2}$/.test(month)) throw new InputError("competence", "Mês inválido.");
    const limit = money(fd, "limit", { allowZero: true });
    const categoryId = uuid(fd, "category_id", { required: true, label: "a categoria" })!;
    const supabase = await createClient();
    if (!limit) {
      const { error } = await supabase.from("budgets").delete().eq("category_id", categoryId).eq("competence", `${month}-01`);
      if (error) return fromDbError(error);
      return { ok: true, message: "Orçamento removido." };
    }
    const { error } = await supabase
      .from("budgets")
      .upsert({ category_id: categoryId, competence: `${month}-01`, limit_cents: limit }, { onConflict: "user_id,category_id,competence" });
    if (error) return fromDbError(error);
    return { ok: true, message: "Orçamento salvo." };
  });
}

export async function copyBudgets(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const from = str(fd, "from", { required: true })!;
    const to = str(fd, "to", { required: true })!;
    const supabase = await createClient();
    const { data, error } = await supabase.from("budgets").select("category_id, limit_cents").eq("competence", `${from}-01`);
    if (error) return fromDbError(error);
    if (!data?.length) return { ok: false, message: "O mês de origem não tem orçamento." };
    const { error: e2 } = await supabase
      .from("budgets")
      .upsert(data.map((b) => ({ ...b, competence: `${to}-01` })), { onConflict: "user_id,category_id,competence", ignoreDuplicates: true });
    if (e2) return fromDbError(e2);
    return { ok: true, message: "Orçamentos copiados (os já definidos foram mantidos)." };
  });
}

export async function saveGoal(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id");
    const row = {
      name: str(fd, "name", { required: true, max: 80, label: "o nome" }),
      target_cents: money(fd, "target", { required: true, label: "o valor-alvo" }),
      deadline: date(fd, "deadline", { required: false }),
      active: id ? bool(fd, "active") : true,
    };
    const supabase = await createClient();
    const { error } = id ? await supabase.from("goals").update(row).eq("id", id) : await supabase.from("goals").insert(row);
    if (error) return fromDbError(error);
    return { ok: true, message: "Meta salva." };
  });
}

export async function saveRule(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id");
    const kind = oneOf(fd, "kind", ["income", "expense"] as const);
    const method = str(fd, "method", { required: true, label: "a conta ou cartão" })!;
    const startOn = date(fd, "start_on")!;
    const row = {
      name: str(fd, "name", { required: true, max: 80, label: "o nome" }),
      kind,
      amount_cents: money(fd, "amount", { required: true }),
      frequency: oneOf(fd, "frequency", ["weekly", "monthly", "yearly"] as const),
      start_on: startOn,
      end_on: date(fd, "end_on", { required: false }),
      account_id: method.startsWith("acc:") ? method.slice(4) : null,
      card_id: method.startsWith("card:") && kind === "expense" ? method.slice(5) : null,
      category_id: uuid(fd, "category_id"),
      source_id: uuid(fd, "source_id"),
      classification: kind === "expense" ? oneOf(fd, "classification", CLASSES, "essential") : null,
      is_subscription: bool(fd, "is_subscription"),
      active: id ? bool(fd, "active") : true,
    };
    if (!row.account_id && !row.card_id) throw new InputError("method", "Escolha a conta ou o cartão.");
    const supabase = await createClient();
    if (id) {
      const { error } = await supabase.from("recurring_rules").update(row).eq("id", id);
      if (error) return fromDbError(error);
      // Série futura: apaga somente previsões pendentes de hoje em diante; histórico fica intacto.
      const { error: e2 } = await supabase.from("occurrences").delete().eq("rule_id", id).eq("status", "pending").gte("due_on", todayISO());
      if (e2) return fromDbError(e2);
      return { ok: true, message: "Recorrência atualizada a partir de hoje. O histórico não mudou." };
    }
    const { error } = await supabase.from("recurring_rules").insert(row);
    if (error) return fromDbError(error);
    return { ok: true, message: "Recorrência criada." };
  });
}

/** Confirma uma ocorrência: cria o lançamento real (conta ou cartão) uma única vez. */
export async function confirmOccurrence(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid(fd, "id", { required: true })!;
    const supabase = await createClient();
    const { data: occ } = await supabase.from("occurrences").select("*, recurring_rules(*)").eq("id", id).single();
    if (!occ) return { ok: false, message: "Ocorrência não encontrada." };
    if (occ.status !== "pending") return { ok: true, message: "Esta ocorrência já foi tratada." };
    const rule = occ.recurring_rules;
    const amount = money(fd, "amount", { required: true })!;
    const occurredOn = date(fd, "occurred_on")!;
    if (rule.card_id) {
      const { data: card } = await supabase.from("cards").select("closing_day, due_day").eq("id", rule.card_id).single();
      if (!card) return { ok: false, message: "Cartão não encontrado." };
      const plan = buildInstallmentPlan({ totalCents: amount, installments: 1, purchasedOn: occurredOn, closingDay: card.closing_day, dueDay: card.due_day });
      const { error } = await supabase.rpc("create_card_purchase", {
        p_card_id: rule.card_id,
        p_purchased_on: occurredOn,
        p_total_cents: amount,
        p_installments: plan,
        p_description: rule.name,
        p_category_id: rule.category_id,
        p_source_id: rule.source_id,
        p_classification: rule.classification ?? "essential",
        p_client_request_id: id,
        p_allow_closed: bool(fd, "allow_closed"),
      });
      if (error) return fromDbError(error);
    } else {
      const { error } = await supabase.from("transactions").insert({
        kind: rule.kind,
        occurred_on: occurredOn,
        amount_cents: amount,
        account_id: rule.account_id,
        category_id: rule.category_id,
        source_id: rule.source_id,
        classification: rule.kind === "expense" ? (rule.classification ?? "essential") : null,
        description: rule.name,
        occurrence_id: id,
        client_request_id: id,
      });
      if (error && error.code !== "23505") return fromDbError(error);
    }
    const { error } = await supabase.from("occurrences").update({ status: "done", amount_cents: amount }).eq("id", id);
    if (error) return fromDbError(error);
    return { ok: true, message: "Confirmado e lançado." };
  });
}

export async function skipOccurrence(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.from("occurrences").update({ status: "skipped" }).eq("id", uuid(fd, "id", { required: true })!).eq("status", "pending");
    if (error) return fromDbError(error);
    return { ok: true, message: "Ocorrência marcada como pulada." };
  });
}

export async function dismissAlert(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const key = str(fd, "key", { required: true, max: 120 })!;
    const supabase = await createClient();
    const { error } = await supabase.from("notifications").upsert({ kind: "alert", ref_key: key }, { onConflict: "user_id,kind,ref_key", ignoreDuplicates: true });
    if (error) return fromDbError(error);
    return { ok: true };
  });
}

export async function completeWeeklyReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase
      .from("weekly_reviews")
      .upsert({ week_start: weekStart(todayISO()), notes: str(fd, "notes", { max: 1000 }), completed_at: new Date().toISOString() }, { onConflict: "user_id,week_start" });
    if (error) return fromDbError(error);
    return { ok: true, message: "Revisão da semana registrada." };
  });
}

export async function deleteMyAccount(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const confirmation = String(fd.get("confirmation") ?? "");
  if (confirmation !== "EXCLUIR MINHA CONTA") return { ok: false, message: "Digite exatamente EXCLUIR MINHA CONTA." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_account", { p_confirmation: confirmation });
  if (error) return fromDbError(error);
  await supabase.auth.signOut();
  redirect("/login");
}

export async function saveMonthlyGoal(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const goalMin = money(fd, "goal_min", { required: true, allowZero: true, label: "a meta mínima" })!;
    const goalIdeal = money(fd, "goal_ideal", { required: true, allowZero: true, label: "a meta ideal" })!;
    if (goalIdeal < goalMin) throw new InputError("goal_ideal", "A meta ideal precisa ser maior ou igual à mínima.");
    const supabase = await createClient();
    const { error } = await supabase
      .from("settings")
      .update({ goal_min_cents: goalMin, goal_ideal_cents: goalIdeal, goal_paused: bool(fd, "goal_paused") })
      .not("user_id", "is", null);
    if (error) return fromDbError(error);
    return { ok: true, message: "Meta mensal salva." };
  });
}
