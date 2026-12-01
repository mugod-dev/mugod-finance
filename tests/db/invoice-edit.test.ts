import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createDb, createUser } from "./harness";
import { buildInstallmentPlan, invoiceDates, currentOpenCompetence } from "@/lib/finance/cards";
import { addMonths, todayISO } from "@/lib/finance/dates";

const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b1";
const today = todayISO();
let db: PGlite;
let card: string;
let inter: string;
const num = (v: unknown) => Number(v);
const totals = async (invoiceId: string) =>
  (await db.query<Record<string, number>>("select * from invoice_totals where invoice_id = $1", [invoiceId])).rows[0];

beforeAll(async () => {
  db = await createDb();
  await createUser(db, A);
  await createUser(db, B);
  for (const u of [A, B]) {
    await asUser(db, u);
    await db.query(`select public.complete_onboarding($1::jsonb, $2::jsonb, null, 50000, 60000, 0)`, [
      JSON.stringify([{ name: "Inter", kind: "checking", opening_balance_cents: 100000, opening_date: addMonths(today, -3) }]),
      JSON.stringify([{ name: "Nubank", limit_cents: 500000, closing_day: 28, due_day: 7 }]),
    ]);
  }
  await asUser(db, A);
  card = (await db.query<{ id: string }>("select id from cards")).rows[0].id;
  inter = (await db.query<{ id: string }>("select id from accounts")).rows[0].id;
});

describe("corrigir o total da fatura", () => {
  it("cria ajuste pela diferença, para mais e para menos, sem virar despesa", async () => {
    await asUser(db, A);
    const comp = currentOpenCompetence(today, 28);
    const d = invoiceDates(comp, 28, 7);
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 1, purchasedOn: today, closingDay: 28, dueDay: 7 });
    await db.query("select public.create_card_purchase($1, $2, 30000, $3::jsonb)", [card, today, JSON.stringify(plan)]);
    const inv = (await db.query<{ id: string }>("select id from invoices where competence = $1", [plan[0].competence])).rows[0].id;

    const up = await db.query<{ d: number }>("select public.set_invoice_total($1, $2, $3, $4, 35000) as d", [card, plan[0].competence, plan[0].closing_date, plan[0].due_date]);
    expect(num(up.rows[0].d)).toBe(5000);
    let t = await totals(inv);
    expect(num(t.charges_cents) + num(t.fees_cents) - num(t.credits_cents)).toBe(35000);

    await db.query("select public.set_invoice_total($1, $2, $3, $4, 28000)", [card, plan[0].competence, plan[0].closing_date, plan[0].due_date]);
    t = await totals(inv);
    expect(num(t.charges_cents) + num(t.fees_cents) - num(t.credits_cents)).toBe(28000);
    expect(num((await db.query<{ c: number }>("select count(*) as c from transactions where kind = 'expense'")).rows[0].c)).toBe(0);

    // fatura que ainda não existia (sem compras): é criada com o total informado
    const next = addMonths(comp, 2);
    const nd = invoiceDates(next, 28, 7);
    await db.query("select public.set_invoice_total($1, $2, $3, $4, 12345)", [card, nd.competence, nd.closing_date, nd.due_date]);
    const newInv = (await db.query<{ id: string }>("select id from invoices where competence = $1", [nd.competence])).rows[0].id;
    t = await totals(newInv);
    expect(num(t.fees_cents)).toBe(12345);
    void d;
  });

  it("não aceita negativo nem cartão de outra pessoa", async () => {
    await asUser(db, A);
    const d = invoiceDates(currentOpenCompetence(today, 28), 28, 7);
    await expect(db.query("select public.set_invoice_total($1, $2, $3, $4, -1)", [card, d.competence, d.closing_date, d.due_date])).rejects.toThrow(/negativo/);
    await asUser(db, B);
    await expect(db.query("select public.set_invoice_total($1, $2, $3, $4, 100)", [card, d.competence, d.closing_date, d.due_date])).rejects.toThrow(/não encontrado/);
  });
});

describe("editar compra no cartão", () => {
  it("troca valor e parcelas de uma vez e mantém tudo somando certo", async () => {
    await asUser(db, A);
    const plan = buildInstallmentPlan({ totalCents: 60000, installments: 2, purchasedOn: today, closingDay: 28, dueDay: 7 });
    const id = (await db.query<{ id: string }>("select public.create_card_purchase($1, $2, 60000, $3::jsonb, 'TV') as id", [card, today, JSON.stringify(plan)])).rows[0].id;
    const newPlan = buildInstallmentPlan({ totalCents: 90000, installments: 3, purchasedOn: today, closingDay: 28, dueDay: 7 });
    await db.query("select public.update_card_purchase($1, $2, 90000, $3::jsonb)", [id, today, JSON.stringify(newPlan)]);
    const rows = (await db.query<{ amount_cents: number }>("select amount_cents from installments where purchase_id = $1 order by idx", [id])).rows;
    expect(rows.map((r) => num(r.amount_cents))).toEqual([30000, 30000, 30000]);
    const p = (await db.query<{ total_cents: number; installments_count: number }>("select total_cents, installments_count from card_purchases where id = $1", [id])).rows[0];
    expect([num(p.total_cents), num(p.installments_count)]).toEqual([90000, 3]);
    // plano que não soma é recusado e nada muda
    const bad = buildInstallmentPlan({ totalCents: 1000, installments: 1, purchasedOn: today, closingDay: 28, dueDay: 7 });
    await expect(db.query("select public.update_card_purchase($1, $2, 2000, $3::jsonb)", [id, today, JSON.stringify(bad)])).rejects.toThrow(/não somam/);
    expect(num((await db.query<{ c: number }>("select count(*) as c from installments where purchase_id = $1", [id])).rows[0].c)).toBe(3);
    // outra pessoa não edita
    await asUser(db, B);
    await expect(db.query("select public.update_card_purchase($1, $2, 90000, $3::jsonb)", [id, today, JSON.stringify(newPlan)])).rejects.toThrow(/não encontrada/);
  });

  it("parcela em fatura fechada exige confirmação", async () => {
    await asUser(db, A);
    const old = addMonths(today, -1);
    const plan = buildInstallmentPlan({ totalCents: 5000, installments: 1, purchasedOn: old, closingDay: 28, dueDay: 7, firstCompetence: addMonths(today, -1) });
    const id = (await db.query<{ id: string }>("select public.create_card_purchase($1, $2, 5000, $3::jsonb, null, null, null, 'non_essential', null, true) as id", [card, old, JSON.stringify(plan)])).rows[0].id;
    const np = buildInstallmentPlan({ totalCents: 6000, installments: 1, purchasedOn: old, closingDay: 28, dueDay: 7, firstCompetence: addMonths(today, -1) });
    await expect(db.query("select public.update_card_purchase($1, $2, 6000, $3::jsonb)", [id, old, JSON.stringify(np)])).rejects.toThrow(/fechada/);
    await db.query("select public.update_card_purchase($1, $2, 6000, $3::jsonb, true)", [id, old, JSON.stringify(np)]);
  });
});

describe("pagar fatura pelo robô", () => {
  it("service role paga em nome do dono; usuário não paga em nome de outro", async () => {
    await asUser(db, A);
    const inv = (await db.query<{ invoice_id: string }>("select invoice_id from invoice_totals where charges_cents + fees_cents - credits_cents - paid_cents > 0 order by competence limit 1")).rows[0].invoice_id;
    await asService(db);
    await db.query("select public.pay_invoice_for($1, $2, $3, 1000, $4)", [A, inv, inter, today]);
    await asUser(db, A);
    expect(num((await totals(inv)).paid_cents)).toBe(1000);
    await asUser(db, B);
    await expect(db.query("select public.pay_invoice_for($1, $2, $3, 1000, $4)", [A, inv, inter, today])).rejects.toThrow(/Não autorizado/);
  });
});
