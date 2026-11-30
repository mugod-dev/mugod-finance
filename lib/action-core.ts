import "server-only";
import { revalidatePath } from "next/cache";
import { isISODate } from "./finance/dates";
import { parseMoney } from "./finance/money";
import type { ActionResult } from "./action-types";
import { isDemo } from "./demo";

export class InputError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function str(fd: FormData, name: string, opts: { required?: boolean; max?: number; label?: string } = {}): string | null {
  const raw = fd.get(name);
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    if (opts.required) throw new InputError(name, `Informe ${opts.label ?? "este campo"}.`);
    return null;
  }
  if (opts.max && value.length > opts.max) throw new InputError(name, `Use no máximo ${opts.max} caracteres.`);
  return value;
}

export function money(fd: FormData, name: string, opts: { required?: boolean; allowZero?: boolean; allowNegative?: boolean; label?: string } = {}): number | null {
  const raw = str(fd, name, { required: opts.required, label: opts.label ?? "o valor" });
  if (raw === null) return null;
  const cents = parseMoney(raw);
  if (cents === null) throw new InputError(name, "Valor inválido. Use o formato 1.234,56.");
  if (!opts.allowNegative && cents < 0) throw new InputError(name, "O valor não pode ser negativo.");
  if (!opts.allowZero && cents === 0) throw new InputError(name, "O valor deve ser maior que zero.");
  return cents;
}

export function date(fd: FormData, name: string, opts: { required?: boolean } = { required: true }): string | null {
  const raw = str(fd, name, { required: opts.required, label: "a data" });
  if (raw === null) return null;
  if (!isISODate(raw)) throw new InputError(name, "Data inválida.");
  return raw;
}

export function uuid(fd: FormData, name: string, opts: { required?: boolean; label?: string } = {}): string | null {
  const raw = str(fd, name, { required: opts.required, label: opts.label });
  if (raw === null) return null;
  if (!UUID.test(raw)) throw new InputError(name, "Seleção inválida.");
  return raw;
}

export function int(fd: FormData, name: string, min: number, max: number, opts: { required?: boolean; label?: string } = {}): number | null {
  const raw = str(fd, name, { required: opts.required, label: opts.label });
  if (raw === null) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new InputError(name, `Use um número entre ${min} e ${max}.`);
  return n;
}

export function oneOf<T extends string>(fd: FormData, name: string, values: readonly T[], fallback?: T): T {
  const raw = str(fd, name);
  if (raw && (values as readonly string[]).includes(raw)) return raw as T;
  if (fallback !== undefined) return fallback;
  throw new InputError(name, "Opção inválida.");
}

export function bool(fd: FormData, name: string): boolean {
  const v = fd.get(name);
  return v === "on" || v === "true" || v === "1";
}

/** Mensagens do banco em português; erros técnicos não vazam detalhes. */
export function fromDbError(error: { message: string; hint?: string | null; code?: string | null }): ActionResult {
  if (error.hint === "closed_invoice") return { ok: false, message: error.message, needsClosedConfirm: true };
  if (error.code === "23505") return { ok: false, message: "Esse registro já existe (nome repetido ou envio duplicado)." };
  if (error.code === "23503") return { ok: false, message: "Não dá para excluir: há lançamentos ligados a este item. Desative-o em vez de excluir." };
  if (error.code === "23514") return { ok: false, message: "Algum valor não passou nas regras (confira valores e datas)." };
  if (error.code === "42501") return { ok: false, message: "Sem permissão para esta ação. Entre novamente." };
  if (error.code === "P0001" || error.code === "28000") return { ok: false, message: error.message };
  console.error("[db]", error.code, error.message);
  return { ok: false, message: "Não foi possível salvar. Tente de novo." };
}

export async function run(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  if (isDemo()) return { ok: false, message: "Modo demonstração: nada é salvo." };
  try {
    const result = await fn();
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof InputError) return { ok: false, fieldErrors: { [error.field]: error.message }, message: error.message };
    // redirect() lança um erro especial que precisa subir.
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("[action]", error);
    return { ok: false, message: "Algo deu errado. Tente de novo." };
  }
}
