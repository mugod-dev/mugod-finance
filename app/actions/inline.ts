"use server";

import { createClient } from "@/lib/supabase/server";
import { InputError, fromDbError, run } from "@/lib/action-core";
import { InlineError, parseInline } from "@/lib/inline";
import { getSnapshot } from "@/lib/data";
import type { ActionResult } from "@/lib/action-types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Salva um único campo editado direto no dashboard. */
export async function updateField(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const entity = String(fd.get("entity") ?? "");
    const field = String(fd.get("field") ?? "");
    const id = String(fd.get("id") ?? "");
    let value;
    try {
      value = parseInline(entity, field, String(fd.get("value") ?? ""));
    } catch (e) {
      if (e instanceof InlineError) throw new InputError("value", e.message);
      throw e;
    }
    const supabase = await createClient();

    if (entity === "settings") {
      const { error } = await supabase.from("settings").update({ [field]: value }).not("user_id", "is", null);
      if (error) {
        if (error.code === "23514") return { ok: false, message: "A meta ideal precisa ser maior ou igual à mínima." };
        return fromDbError(error);
      }
      return { ok: true, message: "Salvo." };
    }

    if (!UUID.test(id)) throw new InputError("value", "Item inválido.");

    if (entity === "account_balance") {
      const snapshot = await getSnapshot();
      const current = snapshot.balances.get(id);
      if (current === undefined) return { ok: false, message: "Conta não encontrada." };
      const diff = (value as number) - current;
      if (diff === 0) return { ok: true, message: "Saldo já confere." };
      const { error } = await supabase.from("transactions").insert({
        kind: "adjustment",
        direction: diff > 0 ? 1 : -1,
        amount_cents: Math.abs(diff),
        occurred_on: snapshot.today,
        account_id: id,
        description: "Ajuste de saldo (editado no dashboard)",
      });
      if (error) return fromDbError(error);
      return { ok: true, message: "Saldo ajustado." };
    }

    if (entity === "budgets") {
      const month = String(fd.get("competence") ?? "");
      if (!/^\d{4}-\d{2}$/.test(month)) throw new InputError("value", "Mês inválido.");
      if (!value) {
        const { error } = await supabase.from("budgets").delete().eq("category_id", id).eq("competence", `${month}-01`);
        if (error) return fromDbError(error);
        return { ok: true, message: "Limite removido." };
      }
      const { error } = await supabase
        .from("budgets")
        .upsert({ category_id: id, competence: `${month}-01`, limit_cents: value }, { onConflict: "user_id,category_id,competence" });
      if (error) return fromDbError(error);
      return { ok: true, message: "Limite salvo." };
    }

    if (entity === "savings_config") {
      const { error } = await supabase.from("savings_config").upsert({ account_id: id, cdi_percent: value }, { onConflict: "account_id" });
      if (error) return fromDbError(error);
      return { ok: true, message: "Salvo." };
    }

    if (entity === "cards" && field === "limit_cents" && value === null) throw new InputError("value", "Informe o limite.");

    const { error, count } = await supabase.from(entity).update({ [field]: value }, { count: "exact" }).eq("id", id);
    if (error) return fromDbError(error);
    if (count === 0) return { ok: false, message: "Item não encontrado." };
    return { ok: true, message: "Salvo." };
  });
}
