import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createDb, createUser } from "./harness";
import { buildInstallmentPlan } from "@/lib/finance/cards";
import { addMonths, todayISO } from "@/lib/finance/dates";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const today = todayISO();

let db: PGlite;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0];
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const num = (v: unknown) => Number(v);

async function onboard(user: string) {
  await asUser(db, user);
  await db.query(
    `select public.complete_onboarding($1::jsonb, $2::jsonb, $3::jsonb, 50000, 60000, 0)`,
    [
      JSON.stringify([
        { name: "Inter", kind: "checking", opening_balance_cents: 0, opening_date: addMonths(today, -2) },
        { name: "Nubank", kind: "checking", opening_balance_cents: 0, opening_date: addMonths(today, -2) },
      ]),
      JSON.stringify([{ name: "Nubank", limit_cents: 500000, closing_day: 28, due_day: 7 }]),
      JSON.stringify({ name: "Caixinha", opening_balance_cents: 100000, opening_date: addMonths(today, -2), cdi_percent: 110, cdi_confirmed: false }),
    ],
  );
}

const accountId = async (name: string) => (await one<{ id: string }>("select id from accounts where name = $1", [name]))!.id;
const balance = async (name: string) =>
  num((await one<{ balance_cents: number }>("select balance_cents from account_balances where name = $1", [name]))!.balance_cents);

beforeAll(async () => {
  db = await createDb();
  await createUser(db, A);
  await createUser(db, B);
  await onboard(A);
  await onboard(B);
});

describe("configuração inicial", () => {
  it("cria contas, cartão, caixinha, categorias e fontes sem valores inventados", async () => {
    await asUser(db, A);
    expect((await rows("select name from accounts order by sort_order")).map((r) => r.name)).toEqual(["Inter", "Nubank", "Caixinha"]);
    expect(num((await one("select count(*) as c from income_sources"))!.c)).toBe(6);
    expect(num((await one("select count(*) as c from categories"))!.c)).toBeGreaterThan(5);
    const cfg = await one<{ cdi_percent: string; cdi_confirmed: boolean }>("select cdi_percent, cdi_confirmed from savings_config");
    expect(Number(cfg!.cdi_percent)).toBe(110);
    expect(cfg!.cdi_confirmed).toBe(false);
  });
  it("não pode ser repetida", async () => {
    await asUser(db, A);
    await expect(db.query(`select public.complete_onboarding('[{"name":"X","opening_balance_cents":0,"opening_date":"2026-01-01"}]', '[]', null, 1, 2, 0)`)).rejects.toThrow(/já foi concluída/);
  });
});

describe("saldo de fatura informado na configuração inicial", () => {
  it("vira lançamento 'opening' na fatura (dívida), não despesa", async () => {
    const C = "00000000-0000-4000-8000-00000000000c";
    await createUser(db, C);
    await asUser(db, C);
    await db.query(
      `select public.complete_onboarding($1::jsonb, $2::jsonb, null, 50000, 60000, 0)`,
      [
        JSON.stringify([{ name: "Conta", kind: "checking", opening_balance_cents: 1000, opening_date: today }]),
        JSON.stringify([{ name: "Cartão", limit_cents: 100000, closing_day: 28, due_day: 7, opening_invoices: [
          { competence: "2026-10-01", closing_date: "2026-10-28", due_date: "2026-11-07", amount_cents: 12345 },
          { competence: "2026-11-01", closing_date: "2026-11-28", due_date: "2026-12-07", amount_cents: 0 },
        ] }]),
      ],
    );
    const t = await rows<{ fees_cents: number }>("select fees_cents from invoice_totals");
    expect(t.map((r) => num(r.fees_cents))).toEqual([12345]);
    expect(num((await one("select count(*) as c from transactions"))!.c)).toBe(0);
    await db.query("reset role");
    await db.query("delete from auth.users where id = $1", [C]);
  });
});

describe("razão de contas", () => {
  it("receita 1000 aumenta o saldo; transferência mantém o total; despesa reduz", async () => {
    await asUser(db, A);
    const inter = await accountId("Inter");
    const nu = await accountId("Nubank");
    await db.query("insert into transactions (kind, occurred_on, amount_cents, account_id) values ('income', $1, 100000, $2)", [today, inter]);
    expect(await balance("Inter")).toBe(100000);
    await db.query("insert into transactions (kind, occurred_on, amount_cents, account_id, to_account_id) values ('transfer', $1, 20000, $2, $3)", [today, inter, nu]);
    expect(await balance("Inter")).toBe(80000);
    expect(await balance("Nubank")).toBe(20000);
    await db.query("insert into transactions (kind, status, occurred_on, amount_cents, account_id) values ('income', 'planned', $1, 99999, $2)", [today, inter]);
    expect(await balance("Inter")).toBe(80000);
  });

  it("rejeita transferência sem destino, valor zero e data antes do saldo inicial", async () => {
    await asUser(db, A);
    const inter = await accountId("Inter");
    await expect(db.query("insert into transactions (kind, occurred_on, amount_cents, account_id) values ('transfer', $1, 100, $2)", [today, inter])).rejects.toThrow();
    await expect(db.query("insert into transactions (kind, occurred_on, amount_cents, account_id) values ('income', $1, 0, $2)", [today, inter])).rejects.toThrow();
    await expect(db.query("insert into transactions (kind, occurred_on, amount_cents, account_id) values ('income', '2000-01-01', 100, $1)", [inter])).rejects.toThrow(/anterior ao saldo inicial/);
  });

  it("idempotência: mesmo client_request_id não duplica", async () => {
    await asUser(db, A);
    const inter = await accountId("Inter");
    const req = "11111111-1111-4111-8111-111111111111";
    await db.query("insert into transactions (kind, occurred_on, amount_cents, account_id, client_request_id) values ('income', $1, 500, $2, $3)", [today, inter, req]);
    await expect(db.query("insert into transactions (kind, occurred_on, amount_cents, account_id, client_request_id) values ('income', $1, 500, $2, $3)", [today, inter, req])).rejects.toThrow();
    await db.query("delete from transactions where client_request_id = $1", [req]);
  });

  it("estorno não ultrapassa a despesa original e tipo não muda na edição", async () => {
    await asUser(db, A);
    const inter = await accountId("Inter");
    const exp = await one<{ id: string }>("insert into transactions (kind, occurred_on, amount_cents, account_id, classification) values ('expense', $1, 3000, $2, 'essential') returning id", [today, inter]);
    await db.query("insert into transactions (kind, occurred_on, amount_cents, account_id, refund_of) values ('refund', $1, 2000, $2, $3)", [today, inter, exp!.id]);
    await expect(db.query("insert into transactions (kind, occurred_on, amount_cents, account_id, refund_of) values ('refund', $1, 1001, $2, $3)", [today, inter, exp!.id])).rejects.toThrow(/ultrapassa/);
    await expect(db.query("update transactions set kind = 'income', classification = null where id = $1", [exp!.id])).rejects.toThrow(/tipo/);
    await db.query("delete from transactions where refund_of = $1", [exp!.id]);
    await db.query("delete from transactions where id = $1", [exp!.id]);
    expect(await balance("Inter")).toBe(80000);
  });
});

describe("cartão: compra parcelada, pagamento e estorno", () => {
  it("compra 300 em 3x cria três parcelas de 100 em três faturas, sem mexer no caixa", async () => {
    await asUser(db, A);
    const card = (await one<{ id: string }>("select id from cards where name = 'Nubank'"))!.id;
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: today, closingDay: 28, dueDay: 7 });
    const before = await balance("Inter");
    const id = (await one<{ id: string }>(
      "select public.create_card_purchase($1, $2, 30000, $3::jsonb, 'Fone', null, null, 'non_essential', '22222222-2222-4222-8222-222222222222') as id",
      [card, today, JSON.stringify(plan)],
    ))!.id;
    const inst = await rows<{ amount_cents: number }>("select amount_cents from installments where purchase_id = $1 order by idx", [id]);
    expect(inst.map((r) => num(r.amount_cents))).toEqual([10000, 10000, 10000]);
    const totals = await rows<{ charges_cents: number }>("select charges_cents from invoice_totals where card_id = $1 order by competence", [card]);
    expect(totals.map((r) => num(r.charges_cents))).toEqual([10000, 10000, 10000]);
    expect(await balance("Inter")).toBe(before);

    // repetir a mesma requisição não duplica
    const again = (await one<{ id: string }>(
      "select public.create_card_purchase($1, $2, 30000, $3::jsonb, 'Fone', null, null, 'non_essential', '22222222-2222-4222-8222-222222222222') as id",
      [card, today, JSON.stringify(plan)],
    ))!.id;
    expect(again).toBe(id);
    expect(num((await one("select count(*) as c from installments"))!.c)).toBe(3);
  });

  it("rejeita parcelas que não somam o total", async () => {
    await asUser(db, A);
    const card = (await one<{ id: string }>("select id from cards"))!.id;
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: today, closingDay: 28, dueDay: 7 });
    plan[2].amount_cents = 9999;
    await expect(db.query("select public.create_card_purchase($1, $2, 30000, $3::jsonb)", [card, today, JSON.stringify(plan)])).rejects.toThrow(/não somam/);
  });

  it("fatura fechada não muda silenciosamente", async () => {
    await asUser(db, A);
    const card = (await one<{ id: string }>("select id from cards"))!.id;
    const old = addMonths(today, -1);
    const plan = buildInstallmentPlan({ totalCents: 1000, installments: 1, purchasedOn: old, closingDay: 28, dueDay: 7, firstCompetence: addMonths(today, -1) });
    await expect(db.query("select public.create_card_purchase($1, $2, 1000, $3::jsonb)", [card, old, JSON.stringify(plan)])).rejects.toThrow(/já fechou/);
    const ok = await one<{ id: string }>("select public.create_card_purchase($1, $2, 1000, $3::jsonb, null, null, null, 'non_essential', null, true) as id", [card, old, JSON.stringify(plan)]);
    await expect(db.query("select public.delete_card_purchase($1)", [ok!.id])).rejects.toThrow(/fechada/);
    await db.query("select public.delete_card_purchase($1, true)", [ok!.id]);
  });

  it("pagar 100: caixa -100, dívida -100, sem nova despesa; não paga além do saldo; parcial deixa saldo", async () => {
    await asUser(db, A);
    const inter = await accountId("Inter");
    const first = (await one<{ invoice_id: string }>("select invoice_id from invoice_totals where charges_cents > 0 order by competence limit 1"))!.invoice_id;
    const cashBefore = await balance("Inter");
    const expensesBefore = num((await one("select count(*) as c from transactions where kind = 'expense'"))!.c);
    await db.query("select public.pay_invoice($1, $2, 4000, $3, '33333333-3333-4333-8333-333333333333')", [first, inter, today]);
    await db.query("select public.pay_invoice($1, $2, 4000, $3, '33333333-3333-4333-8333-333333333333')", [first, inter, today]); // repetido
    expect(await balance("Inter")).toBe(cashBefore - 4000);
    let t = await one<Record<string, number>>("select * from invoice_totals where invoice_id = $1", [first]);
    expect(num(t!.charges_cents) - num(t!.paid_cents)).toBe(6000);
    await db.query("select public.pay_invoice($1, $2, 6000, $3)", [first, inter, today]);
    t = await one<Record<string, number>>("select * from invoice_totals where invoice_id = $1", [first]);
    expect(num(t!.paid_cents)).toBe(10000);
    expect(await balance("Inter")).toBe(cashBefore - 10000);
    await expect(db.query("select public.pay_invoice($1, $2, 1, $3)", [first, inter, today])).rejects.toThrow(/maior que o saldo/);
    expect(num((await one("select count(*) as c from transactions where kind = 'expense'"))!.c)).toBe(expensesBefore);
  });

  it("excluir o pagamento devolve o caixa e reabre a dívida", async () => {
    await asUser(db, A);
    const pay = await one<{ id: string }>("select id from transactions where kind = 'card_payment' and amount_cents = 6000");
    const cash = await balance("Inter");
    await db.query("delete from transactions where id = $1", [pay!.id]);
    expect(await balance("Inter")).toBe(cash + 6000);
    expect(num((await one("select count(*) as c from invoice_payments"))!.c)).toBe(1);
  });

  it("estorno vinculado à compra e limitado ao valor", async () => {
    await asUser(db, A);
    const purchase = (await one<{ id: string }>("select id from card_purchases where description = 'Fone'"))!.id;
    const open = (await one<{ invoice_id: string }>("select invoice_id from invoice_totals where closing_date > $1 order by competence limit 1", [today]))!.invoice_id;
    await db.query("select public.add_card_adjustment($1, 'refund', 10000, $2, $3)", [open, today, purchase]);
    await expect(db.query("select public.add_card_adjustment($1, 'refund', 20001, $2, $3)", [open, today, purchase])).rejects.toThrow(/ultrapassa/);
    await expect(db.query("select public.add_card_adjustment($1, 'refund', 100, $2, null)", [open, today])).rejects.toThrow(/vinculado/);
    await db.query("select public.add_card_adjustment($1, 'interest', 250, $2)", [open, today]);
    const t = await one<Record<string, number>>("select * from invoice_totals where invoice_id = $1", [open]);
    expect(num(t!.credits_cents)).toBe(10000);
    expect(num(t!.fees_cents)).toBe(250);
  });
});

describe("isolamento entre usuários (RLS)", () => {
  it("usuário B não vê nem altera dados de A", async () => {
    await asUser(db, A);
    const aInter = await accountId("Inter");
    const aCard = (await one<{ id: string }>("select id from cards"))!.id;
    const aInvoice = (await one<{ invoice_id: string }>("select invoice_id from invoice_totals limit 1"))!.invoice_id;

    await asUser(db, B);
    expect(num((await one("select count(*) as c from transactions"))!.c)).toBe(0);
    expect(num((await one("select count(*) as c from card_purchases"))!.c)).toBe(0);
    expect(num((await one("select count(*) as c from audit_events where user_id = $1", [A]))!.c)).toBe(0);
    expect(num((await one("select count(*) as c from settings where user_id = $1", [A]))!.c)).toBe(0);
    expect((await rows("select * from account_balances where account_id = $1", [aInter])).length).toBe(0);

    const upd = await db.query("update accounts set opening_balance_cents = 1 where id = $1", [aInter]);
    expect(upd.affectedRows ?? 0).toBe(0);
    const del = await db.query("delete from transactions where account_id = $1", [aInter]);
    expect(del.affectedRows ?? 0).toBe(0);

    // inserir com user_id de A é barrado pelo WITH CHECK
    await expect(db.query("insert into accounts (user_id, name, kind, opening_date) values ($1, 'Hack', 'cash', $2)", [A, today])).rejects.toThrow(/row-level security/);
    // referenciar a conta de A a partir de B é barrado pela FK composta
    await expect(db.query("insert into transactions (kind, occurred_on, amount_cents, account_id) values ('income', $1, 100, $2)", [today, aInter])).rejects.toThrow();
    // RPCs também respeitam o dono
    await expect(db.query("select public.create_card_purchase($1, $2, 100, '[]'::jsonb)", [aCard, today])).rejects.toThrow(/não encontrado/);
    const bInter = await accountId("Inter");
    await expect(db.query("select public.pay_invoice($1, $2, 100, $3)", [aInvoice, bInter, today])).rejects.toThrow(/não encontrada/);

    await asUser(db, A);
    expect(num((await one<{ opening_balance_cents: number }>("select opening_balance_cents from accounts where id = $1", [aInter]))!.opening_balance_cents)).toBe(0);
  });

  it("visitante sem sessão não lê nada", async () => {
    await asUser(db, null);
    await expect(db.query("select * from transactions")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.bootstrap_user()")).rejects.toThrow(/permission denied/);
  });

  it("auditoria registra ações sem valores e não pode ser apagada", async () => {
    await asUser(db, A);
    const cols = (await rows<{ column_name: string }>("select column_name from information_schema.columns where table_name = 'audit_events'")).map((r) => r.column_name);
    expect(cols).not.toContain("amount_cents");
    expect(num((await one("select count(*) as c from audit_events"))!.c)).toBeGreaterThan(0);
    await expect(db.query("delete from audit_events")).rejects.toThrow(/permission denied/);
  });
});

describe("exclusão de conta", () => {
  it("apaga somente o próprio usuário e tudo dele", async () => {
    await asUser(db, B);
    await expect(db.query("select public.delete_my_account('sim')")).rejects.toThrow(/Confirmação/);
    await db.query("select public.delete_my_account('EXCLUIR MINHA CONTA')");
    await db.query("reset role");
    expect(num((await one("select count(*) as c from auth.users where id = $1", [B]))!.c)).toBe(0);
    expect(num((await one("select count(*) as c from accounts where user_id = $1", [B]))!.c)).toBe(0);
    expect(num((await one("select count(*) as c from accounts where user_id = $1", [A]))!.c)).toBe(3);
  });
});
