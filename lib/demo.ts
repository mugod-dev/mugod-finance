import type { Snapshot } from "./db-types";
import { addDays, addMonths, monthStart, todayISO } from "./finance/dates";
import { balances } from "./finance/ledger";
import { buildInstallmentPlan } from "./finance/cards";
import type { Account, Tx } from "./finance/types";

/**
 * Modo demonstração: SOMENTE para desenvolvimento local e testes de interface.
 * Dados 100% fictícios, nada é salvo. Desligado sempre que o app roda na Vercel.
 */
export function isDemo(): boolean {
  return process.env.MUGOD_DEMO === "1" && !process.env.VERCEL && !process.env.VERCEL_ENV;
}

export function demoSnapshot(): Snapshot {
  const today = todayISO();
  const m0 = monthStart(today);
  const d = (n: number) => addDays(m0, n);
  const accounts: Account[] = [
    { id: "00000000-0000-4000-8000-000000000001", name: "Conta Demo A", kind: "checking", opening_balance_cents: 120000, opening_date: m0, active: true },
    { id: "00000000-0000-4000-8000-000000000002", name: "Conta Demo B", kind: "checking", opening_balance_cents: 30000, opening_date: m0, active: true },
    { id: "00000000-0000-4000-8000-000000000003", name: "Caixinha Demo", kind: "savings", opening_balance_cents: 200000, opening_date: m0, active: true },
  ];
  const [a, b, cx] = accounts.map((x) => x.id);
  const src = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"];
  const cat = ["00000000-0000-4000-8000-0000000000c1", "00000000-0000-4000-8000-0000000000c2", "00000000-0000-4000-8000-0000000000c3"];
  const card = "00000000-0000-4000-8000-0000000000d1";
  const transactions: Tx[] = [
    { id: "00000000-0000-4000-8000-0000000000e1", kind: "income", status: "confirmed", occurred_on: d(0), amount_cents: 100000, account_id: a, source_id: src[0], description: "Projeto fictício" },
    { id: "00000000-0000-4000-8000-0000000000e2", kind: "expense", status: "confirmed", occurred_on: d(1), amount_cents: 25000, account_id: a, category_id: cat[0], classification: "essential", description: "Mercado (demo)" },
    { id: "00000000-0000-4000-8000-0000000000e3", kind: "transfer", status: "confirmed", occurred_on: d(1), amount_cents: 50000, account_id: a, to_account_id: cx, description: "Aporte na caixinha" },
    { id: "00000000-0000-4000-8000-0000000000e4", kind: "yield", status: "confirmed", occurred_on: d(1), amount_cents: 1000, account_id: cx, description: "Rendimento efetivo" },
    { id: "00000000-0000-4000-8000-0000000000e5", kind: "expense", status: "confirmed", occurred_on: d(2), amount_cents: 4500, account_id: b, category_id: cat[1], classification: "impulsive", description: "Lanche (demo)" },
    { id: "00000000-0000-4000-8000-0000000000e6", kind: "income", status: "planned", occurred_on: addDays(today, 5) > addMonths(m0, 1) ? today : addDays(today, 5), amount_cents: 80000, account_id: a, source_id: src[1], description: "Receita prevista (demo)" },
  ];
  const plan = buildInstallmentPlan({ totalCents: 30000, installments: 3, purchasedOn: d(1), closingDay: 25, dueDay: 5 });
  const invoices = plan.map((p, i) => ({
    invoice_id: `00000000-0000-4000-8000-0000000000f${i}`,
    card_id: card,
    card_name: "Cartão Demo",
    competence: p.competence,
    closing_date: p.closing_date,
    due_date: p.due_date,
    charges_cents: p.amount_cents,
    fees_cents: 0,
    credits_cents: 0,
    paid_cents: 0,
  }));
  return {
    userId: "demo",
    email: "demonstracao@exemplo.invalid",
    today,
    settings: { goal_min_cents: 50000, goal_ideal_cents: 60000, goal_paused: false, contribution_bps: 2000, horizon_days: null, essential_provision_cents: 40000, impulse_wait_hours: 48, strict_mode: false, theme: "dark", onboarded_at: today },
    accounts,
    balances: balances(accounts, transactions),
    categories: [
      { id: cat[0], name: "Mercado", kind: "expense", default_classification: "essential", is_professional: false, active: true },
      { id: cat[1], name: "Lazer", kind: "expense", default_classification: "non_essential", is_professional: false, active: true },
      { id: cat[2], name: "Ferramentas e software", kind: "expense", default_classification: "essential", is_professional: true, active: true },
    ],
    sources: [
      { id: src[0], name: "Fonte Demo 1", color: "#35D49A", icon: "briefcase", monthly_target_cents: 150000, active: true },
      { id: src[1], name: "Fonte Demo 2", color: "#60A5FA", icon: "compass", monthly_target_cents: null, active: true },
    ],
    cards: [{ id: card, name: "Cartão Demo", limit_cents: 200000, personal_limit_cents: 100000, limit_adjustment_cents: 0, closing_day: 25, due_day: 5, active: true }],
    invoices,
    transactions,
    purchases: [{ id: "00000000-0000-4000-8000-0000000000b1", card_id: card, purchased_on: d(1), total_cents: 30000, installments_count: 3, category_id: cat[1], source_id: null, classification: "non_essential", description: "Fone (demo)" }],
    installments: plan.map((p, i) => ({ id: `00000000-0000-4000-8000-0000000001${i}0`, purchase_id: "00000000-0000-4000-8000-0000000000b1", idx: p.idx, amount_cents: p.amount_cents, competence: p.competence, invoice_id: invoices[i].invoice_id, classification: "non_essential", category_id: cat[1], source_id: null, purchased_on: d(1) })),
    adjustments: [],
    savingsConfig: [{ id: "00000000-0000-4000-8000-0000000000aa", account_id: cx, cdi_percent: 110, cdi_confirmed: false, scenario_annual_rate_bps: null }],
    goals: [{ id: "00000000-0000-4000-8000-0000000000ab", name: "Reserva (demo)", target_cents: 500000, deadline: addMonths(today, 6), active: true }],
    budgets: [{ id: "00000000-0000-4000-8000-0000000000ac", category_id: cat[1], competence: m0, limit_cents: 40000 }],
    rules: [],
    occurrences: [],
    reviews: [],
    weeklyReviews: [],
    payments: [],
    dismissed: new Set(),
  };
}
