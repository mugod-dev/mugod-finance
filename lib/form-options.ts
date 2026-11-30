import type { Snapshot } from "./db-types";

export interface FormOptions {
  today: string;
  accounts: { id: string; name: string; kind: string }[];
  cards: { id: string; name: string }[];
  categories: { id: string; name: string; default_classification: "essential" | "non_essential" | "impulsive"; is_professional: boolean }[];
  sources: { id: string; name: string }[];
  goals: { id: string; name: string }[];
}

export function formOptions(s: Snapshot): FormOptions {
  return {
    today: s.today,
    accounts: s.accounts.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, kind: a.kind })),
    cards: s.cards.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name })),
    categories: s.categories.filter((c) => c.active && c.kind === "expense").map((c) => ({ id: c.id, name: c.name, default_classification: c.default_classification, is_professional: c.is_professional })),
    sources: s.sources.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name })),
    goals: s.goals.filter((g) => g.active).map((g) => ({ id: g.id, name: g.name })),
  };
}

export const CLASS_LABEL = { essential: "Essencial", non_essential: "Não essencial", impulsive: "Impulsiva" } as const;
export const KIND_LABEL: Record<string, string> = {
  income: "Receita",
  expense: "Despesa",
  transfer: "Transferência",
  adjustment: "Ajuste",
  refund: "Estorno",
  yield: "Rendimento",
  card_payment: "Pagamento de fatura",
};
export const ACCOUNT_KIND_LABEL: Record<string, string> = { checking: "Conta corrente", cash: "Dinheiro", savings: "Caixinha", investment: "Investimento" };
