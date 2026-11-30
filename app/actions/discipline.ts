"use server";

import { createClient } from "@/lib/supabase/server";
import { InputError, bool, fromDbError, int, money, oneOf, run, str, uuid } from "@/lib/action-core";
import { checkPurchase } from "@/lib/finance/discipline";
import { computeOverview } from "@/lib/finance/overview";
import { getSnapshot } from "@/lib/data";
import type { ActionResult } from "@/lib/action-types";

export async function createPurchaseReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const amount = money(fd, "amount", { required: true })!;
    const installments = int(fd, "installments", 1, 48) ?? 1;
    if (amount < installments) throw new InputError("installments", "Valor pequeno demais para tantas parcelas.");
    const need = oneOf(fd, "need", ["essential", "non_essential", "impulsive"] as const);
    const categoryId = uuid(fd, "category_id");
    const snapshot = await getSnapshot();
    const o = computeOverview(snapshot);
    const budget = categoryId ? o.monthBudgets.find((b) => b.category_id === categoryId) : undefined;
    const result = checkPurchase({
      amountCents: amount,
      installments,
      need,
      planned: bool(fd, "planned"),
      freeMoneyCents: o.free.freeMoneyCents,
      categoryBudgetRemainingCents: budget ? budget.limit_cents - budget.spent_cents : null,
      strictMode: snapshot.settings.strict_mode,
      waitHours: snapshot.settings.impulse_wait_hours,
      now: new Date(),
    });
    const supabase = await createClient();
    const { error } = await supabase.from("purchase_reviews").insert({
      description: str(fd, "description", { required: true, max: 200, label: "o que quer comprar" }),
      amount_cents: amount,
      installments_count: installments,
      category_id: categoryId,
      need,
      planned: bool(fd, "planned"),
      recommendation: result.recommendation,
      eligible_at: result.eligibleAt?.toISOString() ?? null,
    });
    if (error) return fromDbError(error);
    const label = { ok: "Pode seguir.", alert: "Atenção: compra necessária, mas o caixa está curto.", avoid: "Recomendação: não comprar agora.", wait: "Espere antes de decidir." }[result.recommendation];
    return { ok: true, message: `${label} ${result.reasons.join(" ")}` };
  });
}

export async function decidePurchaseReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const decision = oneOf(fd, "decision", ["bought", "avoided"] as const);
    const justification = str(fd, "justification", { max: 500 });
    if (decision === "bought" && !justification) {
      // Se a recomendação era evitar ou esperar, pedir o porquê ajuda na reflexão (sem bloquear).
      const supabase = await createClient();
      const { data } = await supabase.from("purchase_reviews").select("recommendation").eq("id", uuid(fd, "id", { required: true })!).single();
      if (data && (data.recommendation === "avoid" || data.recommendation === "wait")) {
        throw new InputError("justification", "Escreva em uma frase por que decidiu comprar.");
      }
    }
    const supabase = await createClient();
    const { error } = await supabase
      .from("purchase_reviews")
      .update({ decision, justification, decided_at: new Date().toISOString() })
      .eq("id", uuid(fd, "id", { required: true })!)
      .eq("decision", "pending");
    if (error) return fromDbError(error);
    return {
      ok: true,
      message: decision === "avoided" ? "Compra evitada registrada. Isso não vira saldo: o dinheiro só existe se ficar na conta." : "Decisão registrada. Lance a compra real em Adicionar.",
    };
  });
}

export async function deletePurchaseReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.from("purchase_reviews").delete().eq("id", uuid(fd, "id", { required: true })!);
    if (error) return fromDbError(error);
    return { ok: true, message: "Item removido." };
  });
}
