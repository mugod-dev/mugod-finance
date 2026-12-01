import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";
import { demoSnapshot, isDemo } from "./demo";
import { balances } from "./finance/ledger";
import { addDays, addMonths, todayISO } from "./finance/dates";
import { occurrenceDates } from "./finance/recurrence";
import { toCents } from "./finance/money";
import type { Account, Card, InstallmentRow, Tx } from "./finance/types";
import type { Adjustment, InvoiceRow, Occurrence, Purchase, Rule, SettingsRow, Snapshot } from "./db-types";

const PAGE = 1000;

/** Busca todas as linhas (o PostgREST limita cada resposta a 1000). */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

const cents = <T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T => {
  const copy = { ...row };
  for (const k of keys) if (copy[k] !== null && copy[k] !== undefined) (copy as Record<string, unknown>)[k as string] = toCents(copy[k]);
  return copy;
};

export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  return { supabase, user: data.user };
});

/** Gera ocorrências pendentes das regras ativas até 120 dias à frente. Idempotente (chave regra+data). */
export async function ensureOccurrences(supabase: SupabaseClient, userId: string, rules: Rule[], today: string) {
  const until = addDays(today, 120);
  const rows = rules
    .filter((r) => r.active)
    .flatMap((r) =>
      occurrenceDates(r, addMonths(today, -1) < r.start_on ? r.start_on : addMonths(today, -1), until).map((due_on) => ({
        user_id: userId,
        rule_id: r.id,
        due_on,
        amount_cents: r.amount_cents,
      })),
    );
  if (rows.length === 0) return;
  const { error } = await supabase.from("occurrences").upsert(rows, { onConflict: "rule_id,due_on", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

export const getSnapshot = cache(async (): Promise<Snapshot> => {
  if (isDemo()) return demoSnapshot();
  const { supabase, user } = await getSession();
  const snapshot = await loadSnapshot(supabase, { id: user.id, email: user.email ?? null }, { ensureOccurrences: true });
  if (!snapshot) redirect("/configurar");
  return snapshot;
});

/**
 * Carrega todos os dados de UM usuário. Toda consulta filtra por user_id explicitamente,
 * então é segura também com o cliente de servidor do robô (que não passa pelo RLS).
 * Retorna null se a configuração inicial não foi concluída.
 */
export async function loadSnapshot(
  supabase: SupabaseClient,
  user: { id: string; email: string | null },
  opts: { ensureOccurrences?: boolean } = {},
): Promise<Snapshot | null> {
  const today = todayISO();

  const { data: settingsRow, error: settingsError } = await supabase.from("settings").select("*").eq("user_id", user.id).maybeSingle();
  if (settingsError) throw new Error(settingsError.message);
  if (!settingsRow || !settingsRow.onboarded_at) return null;

  const rulesRaw = await fetchAll<Rule>((f, t) => supabase.from("recurring_rules").select("*").eq("user_id", user.id).order("created_at").range(f, t));
  const rules = rulesRaw.map((r) => cents(r as unknown as Record<string, unknown>, ["amount_cents"]) as unknown as Rule);
  if (opts.ensureOccurrences) await ensureOccurrences(supabase, user.id, rules, today);

  const [accountsRaw, categories, sources, cardsRaw, invoicesRaw, txRaw, purchasesRaw, installmentsRaw, adjustmentsRaw, savingsConfig, goals, budgets, occurrencesRaw, reviews, weeklyReviews, dismissedRaw, payments] =
    await Promise.all([
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("accounts").select("*").eq("user_id", user.id).order("sort_order").order("created_at").range(f, t)),
      fetchAll<Snapshot["categories"][number]>((f, t) => supabase.from("categories").select("*").eq("user_id", user.id).order("name").range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("income_sources").select("*").eq("user_id", user.id).order("created_at").range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("cards").select("*").eq("user_id", user.id).order("created_at").range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("invoice_totals").select("*").eq("user_id", user.id).order("competence").range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("transactions").select("*").eq("user_id", user.id).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("card_purchases").select("*").eq("user_id", user.id).order("purchased_on", { ascending: false }).range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("installments").select("id, purchase_id, idx, amount_cents, competence, invoice_id").eq("user_id", user.id).range(f, t)),
      fetchAll<Record<string, unknown>>((f, t) => supabase.from("card_adjustments").select("*, invoices(competence)").eq("user_id", user.id).range(f, t)),
      fetchAll<Snapshot["savingsConfig"][number]>((f, t) => supabase.from("savings_config").select("*").eq("user_id", user.id).range(f, t)),
      fetchAll<Snapshot["goals"][number]>((f, t) => supabase.from("goals").select("*").eq("user_id", user.id).order("created_at").range(f, t)),
      fetchAll<Snapshot["budgets"][number]>((f, t) => supabase.from("budgets").select("*").eq("user_id", user.id).range(f, t)),
      fetchAll<Occurrence>((f, t) => supabase.from("occurrences").select("*").eq("user_id", user.id).order("due_on").range(f, t)),
      fetchAll<Snapshot["reviews"][number]>((f, t) => supabase.from("purchase_reviews").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).range(f, t)),
      fetchAll<Snapshot["weeklyReviews"][number]>((f, t) => supabase.from("weekly_reviews").select("*").eq("user_id", user.id).order("week_start", { ascending: false }).range(f, t)),
      fetchAll<{ kind: string; ref_key: string }>((f, t) => supabase.from("notifications").select("kind, ref_key").eq("user_id", user.id).range(f, t)),
      fetchAll<{ invoice_id: string; transaction_id: string }>((f, t) => supabase.from("invoice_payments").select("invoice_id, transaction_id").eq("user_id", user.id).range(f, t)),
    ]);

  const accounts = accountsRaw.map((a) => cents(a, ["opening_balance_cents"]) as unknown as Account);
  const transactions = txRaw.map((t) => cents(t, ["amount_cents"]) as unknown as Tx);
  const cards = cardsRaw.map((c) => cents(c, ["limit_cents", "personal_limit_cents", "limit_adjustment_cents"]) as unknown as Card);
  const cardName = new Map(cards.map((c) => [c.id, c.name]));
  const invoices = invoicesRaw.map(
    (i) =>
      ({
        ...(cents(i, ["charges_cents", "fees_cents", "credits_cents", "paid_cents"]) as object),
        card_name: cardName.get(i.card_id as string) ?? "Cartão",
      }) as InvoiceRow,
  );
  const purchases = purchasesRaw.map((p) => cents(p, ["total_cents"]) as unknown as Purchase);
  const purchaseById = new Map(purchases.map((p) => [p.id, p]));
  const installments: InstallmentRow[] = installmentsRaw.map((i) => {
    const p = purchaseById.get(i.purchase_id as string)!;
    return {
      id: i.id as string,
      purchase_id: i.purchase_id as string,
      idx: i.idx as number,
      amount_cents: toCents(i.amount_cents),
      competence: i.competence as string,
      invoice_id: i.invoice_id as string,
      classification: p?.classification ?? "non_essential",
      category_id: p?.category_id ?? null,
      source_id: p?.source_id ?? null,
      purchased_on: p?.purchased_on ?? (i.competence as string),
    };
  });
  const adjustments = adjustmentsRaw.map((a) => {
    const inv = a.invoices as { competence: string } | null;
    const { invoices: _drop, ...rest } = a;
    void _drop;
    return { ...(cents(rest, ["amount_cents"]) as object), competence: inv?.competence ?? "" } as Adjustment;
  });

  const settings = cents(settingsRow as Record<string, unknown>, ["goal_min_cents", "goal_ideal_cents", "essential_provision_cents"]) as unknown as SettingsRow;

  return {
    userId: user.id,
    email: user.email ?? null,
    today,
    settings,
    accounts,
    balances: balances(accounts, transactions),
    categories,
    sources: sources.map((s) => cents(s, ["monthly_target_cents"]) as unknown as Snapshot["sources"][number]),
    cards,
    invoices,
    transactions,
    purchases,
    installments,
    adjustments,
    savingsConfig: savingsConfig.map((s) => ({ ...s, cdi_percent: s.cdi_percent === null ? null : Number(s.cdi_percent) })),
    goals: goals.map((g) => cents(g as unknown as Record<string, unknown>, ["target_cents"]) as unknown as Snapshot["goals"][number]),
    budgets: budgets.map((b) => cents(b as unknown as Record<string, unknown>, ["limit_cents"]) as unknown as Snapshot["budgets"][number]),
    rules,
    occurrences: occurrencesRaw.map((o) => cents(o as unknown as Record<string, unknown>, ["amount_cents"]) as unknown as Occurrence),
    reviews: reviews.map((r) => cents(r as unknown as Record<string, unknown>, ["amount_cents"]) as unknown as Snapshot["reviews"][number]),
    weeklyReviews,
    payments,
    dismissed: new Set(dismissedRaw.map((d) => `${d.kind}:${d.ref_key}`)),
  };
}
