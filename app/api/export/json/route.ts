import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

const TABLES = [
  "settings", "accounts", "income_sources", "categories", "cards", "goals", "transactions", "card_purchases", "installments",
  "invoices", "card_adjustments", "invoice_payments", "savings_config", "budgets", "recurring_rules", "occurrences",
  "purchase_reviews", "weekly_reviews",
] as const;

/** Exportação integral dos dados do usuário (para backup/recuperação). */
export async function GET() {
  if (!getSupabaseEnv()) return NextResponse.json({ error: "Supabase não configurado" }, { status: 503 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const out: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select("*").range(from, from + 999);
      if (error) return NextResponse.json({ error: `Falha ao exportar ${table}` }, { status: 500 });
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    out[table] = rows;
  }
  const body = JSON.stringify({ app: "mugod-finance", version: 1, exported_at: new Date().toISOString(), currency: "BRL", amounts: "centavos", data: out }, null, 2);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="mugod-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
