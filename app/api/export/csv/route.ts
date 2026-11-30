import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { isISODate } from "@/lib/finance/dates";
import { centsForCSV, toCSV } from "@/lib/finance/csv";
import { KIND_LABEL, CLASS_LABEL } from "@/lib/form-options";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!getSupabaseEnv()) return NextResponse.json({ error: "Supabase não configurado" }, { status: 503 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!isISODate(from) || !isISODate(to)) return NextResponse.json({ error: "Período inválido" }, { status: 400 });

  const [tx, purchases, accounts, categories, sources, cards] = await Promise.all([
    supabase.from("transactions").select("*").gte("occurred_on", from).lte("occurred_on", to).order("occurred_on").limit(10000),
    supabase.from("card_purchases").select("*").gte("purchased_on", from).lte("purchased_on", to).order("purchased_on").limit(10000),
    supabase.from("accounts").select("id, name"),
    supabase.from("categories").select("id, name"),
    supabase.from("income_sources").select("id, name"),
    supabase.from("cards").select("id, name"),
  ]);
  const err = tx.error ?? purchases.error;
  if (err) return NextResponse.json({ error: "Falha ao exportar" }, { status: 500 });
  const name = (list: { id: string; name: string }[] | null, id: string | null) => (id ? (list?.find((x) => x.id === id)?.name ?? "") : "");

  const rows = [
    ...(tx.data ?? []).map((t) => [
      t.occurred_on,
      KIND_LABEL[t.kind] ?? t.kind,
      t.status === "planned" ? "Previsto" : "Confirmado",
      centsForCSV(t.kind === "expense" || t.kind === "card_payment" || (t.kind === "adjustment" && t.direction === -1) ? -Number(t.amount_cents) : Number(t.amount_cents)),
      name(accounts.data, t.account_id),
      name(accounts.data, t.to_account_id),
      name(categories.data, t.category_id),
      t.classification ? CLASS_LABEL[t.classification as keyof typeof CLASS_LABEL] : "",
      name(sources.data, t.source_id),
      "",
      t.description ?? "",
    ]),
    ...(purchases.data ?? []).map((p) => [
      p.purchased_on,
      "Compra no cartão",
      `${p.installments_count}x`,
      centsForCSV(-Number(p.total_cents)),
      "",
      "",
      name(categories.data, p.category_id),
      CLASS_LABEL[p.classification as keyof typeof CLASS_LABEL],
      name(sources.data, p.source_id),
      name(cards.data, p.card_id),
      p.description ?? "",
    ]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  const csv = toCSV(["Data", "Tipo", "Situação", "Valor (R$)", "Conta", "Conta destino", "Categoria", "Classificação", "Fonte", "Cartão", "Descrição"], rows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mugod-${from}-a-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
