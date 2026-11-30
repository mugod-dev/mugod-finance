import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * Postgres real (PGlite/WASM) com um "auth" mínimo igual ao do Supabase:
 * schema auth, tabela auth.users, função auth.uid() lendo request.jwt.claims e os papéis anon/authenticated.
 * As migrations de supabase/migrations rodam sem nenhuma alteração.
 */
const AUTH_STUB = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;
`;

export async function createDb() {
  const db = new PGlite();
  await db.exec(AUTH_STUB);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    try {
      await db.exec(readFileSync(join(dir, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} falhou: ${(error as Error).message}`);
    }
  }
  return db;
}

export async function createUser(db: PGlite, id: string) {
  await db.query("reset role");
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id.slice(0, 4)}@teste.local`]);
}

/** Executa como usuário autenticado (RLS ativo). */
export async function asUser(db: PGlite, id: string | null) {
  await db.query("reset role");
  await db.query("select set_config('request.jwt.claims', $1, false)", [id ? JSON.stringify({ sub: id, role: "authenticated" }) : ""]);
  await db.query(id ? "set role authenticated" : "set role anon");
}
