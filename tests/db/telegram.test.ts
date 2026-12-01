import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createDb, createUser } from "./harness";
import { buildInstallmentPlan } from "@/lib/finance/cards";
import { todayISO } from "@/lib/finance/dates";

const A = "00000000-0000-4000-8000-0000000000aa";
const B = "00000000-0000-4000-8000-0000000000bb";
const today = todayISO();
let db: PGlite;

async function onboard(user: string) {
  await asUser(db, user);
  await db.query(`select public.complete_onboarding($1::jsonb, $2::jsonb, null, 50000, 60000, 0)`, [
    JSON.stringify([{ name: "Inter", kind: "checking", opening_balance_cents: 0, opening_date: today }]),
    JSON.stringify([{ name: "Nubank", limit_cents: 100000, closing_day: 28, due_day: 7 }]),
  ]);
}

beforeAll(async () => {
  db = await createDb();
  await createUser(db, A);
  await createUser(db, B);
  await onboard(A);
  await onboard(B);
});

describe("vínculo do Telegram", () => {
  it("usuário não grava o chat direto, só pelo código", async () => {
    await asUser(db, A);
    await expect(db.query("update settings set telegram_chat_id = 123")).rejects.toThrow(/permission denied/);
    await expect(db.query("update settings set telegram_link_code = 'X'")).rejects.toThrow(/permission denied/);
    // campos normais continuam editáveis
    await db.query("update settings set goal_min_cents = 40000");
    const code = (await db.query<{ c: string }>("select public.telegram_new_link_code() as c")).rows[0].c;
    expect(code).toMatch(/^[0-9A-F]{10}$/);
  });

  it("servidor do robô vincula pelo código válido e desvincula", async () => {
    await asUser(db, A);
    const code = (await db.query<{ c: string }>("select public.telegram_new_link_code() as c")).rows[0].c;
    await asService(db);
    const r = await db.query("update settings set telegram_chat_id = 555, telegram_link_code = null where telegram_link_code = $1 and telegram_link_expires_at > now() returning user_id", [code]);
    expect(r.rows).toHaveLength(1);
    await asUser(db, A);
    expect((await db.query<{ telegram_chat_id: number }>("select telegram_chat_id from settings")).rows[0].telegram_chat_id).toBe(555);
    await db.query("select public.telegram_unlink()");
    expect((await db.query<{ telegram_chat_id: number | null }>("select telegram_chat_id from settings")).rows[0].telegram_chat_id).toBeNull();
  });
});

describe("compra no cartão pelo robô", () => {
  it("service role registra em nome do dono; usuário não age em nome de outro", async () => {
    await asUser(db, A);
    const card = (await db.query<{ id: string }>("select id from cards")).rows[0].id;
    const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: today, closingDay: 28, dueDay: 7 });

    await asService(db);
    const id = (await db.query<{ id: string }>("select public.create_card_purchase_for($1, $2, $3, 30000, $4::jsonb, 'Fone', null, null, 'non_essential') as id", [A, card, today, JSON.stringify(plan)])).rows[0].id;
    expect(id).toBeTruthy();

    await asUser(db, A);
    expect(Number((await db.query<{ c: number }>("select count(*) as c from installments where purchase_id = $1", [id])).rows[0].c)).toBe(3);
    // a função normal do app continua funcionando
    await db.query("select public.create_card_purchase($1, $2, 1000, $3::jsonb)", [card, today, JSON.stringify(buildInstallmentPlan({ totalCents: 1000, installments: 1, purchasedOn: today, closingDay: 28, dueDay: 7 }))]);

    await asUser(db, B);
    await expect(db.query("select public.create_card_purchase_for($1, $2, $3, 1000, '[]'::jsonb)", [A, card, today])).rejects.toThrow(/Não autorizado/);
    await asUser(db, null);
    await expect(db.query("select public.create_card_purchase_for($1, $2, $3, 1000, '[]'::jsonb)", [A, card, today])).rejects.toThrow(/permission denied/);
  });
});
