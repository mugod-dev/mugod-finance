import { isISODate } from "./finance/dates";
import { parseMoney } from "./finance/money";

/**
 * Campos que podem ser editados direto no dashboard. Qualquer coisa fora desta lista é recusada.
 * A validação aqui é pura (testada); o banco ainda aplica as próprias regras e o RLS.
 */
export type InlineKind = "money" | "money_zero" | "money_nullable" | "money_signed" | "text" | "text_nullable" | "date" | "day" | "uuid_nullable" | "uuid" | "classification" | "percent" | "cdi";

export const INLINE_FIELDS: Record<string, Record<string, InlineKind>> = {
  accounts: { name: "text" },
  account_balance: { real_balance: "money_signed" },
  cards: { name: "text", limit_cents: "money_nullable", personal_limit_cents: "money_nullable", closing_day: "day", due_day: "day" },
  transactions: {
    amount_cents: "money",
    description: "text_nullable",
    occurred_on: "date",
    category_id: "uuid_nullable",
    source_id: "uuid_nullable",
    classification: "classification",
    account_id: "uuid",
  },
  card_purchases: { description: "text_nullable", category_id: "uuid_nullable", classification: "classification" },
  settings: { goal_min_cents: "money_nullable", goal_ideal_cents: "money_nullable", essential_provision_cents: "money_nullable", contribution_bps: "percent" },
  income_sources: { monthly_target_cents: "money_nullable", name: "text" },
  savings_config: { cdi_percent: "cdi" },
  budgets: { limit_cents: "money_nullable" },
  invoice_total: { total_cents: "money_zero" },
};

export class InlineError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseInline(entity: string, field: string, raw: string): string | number | null {
  const kind = INLINE_FIELDS[entity]?.[field];
  if (!kind) throw new InlineError("Este campo não pode ser editado aqui.");
  const v = raw.trim();
  switch (kind) {
    case "money":
    case "money_zero":
    case "money_nullable":
    case "money_signed": {
      if (v === "") {
        if (kind === "money_nullable") return null;
        throw new InlineError("Informe um valor.");
      }
      const cents = parseMoney(v);
      if (cents === null) throw new InlineError("Valor inválido. Use o formato 1.234,56.");
      if (kind !== "money_signed" && cents < 0) throw new InlineError("O valor não pode ser negativo.");
      if (kind === "money" && cents === 0) throw new InlineError("O valor deve ser maior que zero.");
      return cents;
    }
    case "text":
      if (!v) throw new InlineError("Não pode ficar vazio.");
      if (v.length > 60) throw new InlineError("Use no máximo 60 caracteres.");
      return v;
    case "text_nullable":
      if (v.length > 200) throw new InlineError("Use no máximo 200 caracteres.");
      return v || null;
    case "date":
      if (!isISODate(v)) throw new InlineError("Data inválida.");
      return v;
    case "day": {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 31) throw new InlineError("Use um dia entre 1 e 31.");
      return n;
    }
    case "uuid":
      if (!UUID.test(v)) throw new InlineError("Escolha uma opção.");
      return v;
    case "uuid_nullable":
      if (!v) return null;
      if (!UUID.test(v)) throw new InlineError("Opção inválida.");
      return v;
    case "classification":
      if (!["essential", "non_essential", "impulsive"].includes(v)) throw new InlineError("Classificação inválida.");
      return v;
    case "percent": {
      const n = Number(v.replace("%", "").replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new InlineError("Use de 0 a 100.");
      return Math.round(n * 100);
    }
    case "cdi": {
      if (!v) return null;
      const n = Number(v.replace("%", "").replace(",", "."));
      if (!Number.isFinite(n) || n <= 0 || n > 1000) throw new InlineError("Use o percentual do CDI ao ano, ex.: 110.");
      return n;
    }
  }
}
