import type { Account, Card, Classification, InstallmentRow, InvoiceTotals, Settings, Tx } from "./finance/types";

export type SettingsRow = Settings & { theme: "dark" | "light"; onboarded_at: string | null };
export interface Category { id: string; name: string; kind: "expense" | "income"; default_classification: Classification; is_professional: boolean; active: boolean }
export interface Source { id: string; name: string; color: string; icon: string; monthly_target_cents: number | null; active: boolean }
export interface Purchase {
  id: string; card_id: string; purchased_on: string; total_cents: number; installments_count: number;
  category_id: string | null; source_id: string | null; classification: Classification; description: string | null;
}
export interface Adjustment {
  id: string; invoice_id: string; kind: "refund" | "credit" | "interest" | "fee" | "opening" | "adjust_up" | "adjust_down"; amount_cents: number;
  purchase_id: string | null; occurred_on: string; description: string | null; competence: string;
}
export interface SavingsConfig { id: string; account_id: string; cdi_percent: number | null; cdi_confirmed: boolean; scenario_annual_rate_bps: number | null }
export interface Goal { id: string; name: string; target_cents: number; deadline: string | null; active: boolean }
export interface Budget { id: string; category_id: string; competence: string; limit_cents: number }
export interface Rule {
  id: string; name: string; kind: "income" | "expense"; amount_cents: number; frequency: "weekly" | "monthly" | "yearly";
  start_on: string; end_on: string | null; account_id: string | null; card_id: string | null; category_id: string | null;
  source_id: string | null; classification: Classification | null; is_subscription: boolean; active: boolean;
}
export interface Occurrence { id: string; rule_id: string; due_on: string; amount_cents: number; status: "pending" | "done" | "skipped" }
export interface PurchaseReview {
  id: string; description: string; amount_cents: number; installments_count: number; category_id: string | null;
  need: Classification; planned: boolean; recommendation: "ok" | "alert" | "avoid" | "wait";
  decision: "pending" | "bought" | "avoided"; eligible_at: string | null; justification: string | null;
  decided_at: string | null; created_at: string;
}
export interface WeeklyReview { id: string; week_start: string; completed_at: string; notes: string | null }
export type InvoiceRow = InvoiceTotals & { card_name: string };

export interface Snapshot {
  userId: string;
  email: string | null;
  today: string;
  settings: SettingsRow;
  accounts: Account[];
  balances: Map<string, number>;
  categories: Category[];
  sources: Source[];
  cards: Card[];
  invoices: InvoiceRow[];
  transactions: Tx[];
  purchases: Purchase[];
  installments: InstallmentRow[];
  adjustments: Adjustment[];
  savingsConfig: SavingsConfig[];
  goals: Goal[];
  budgets: Budget[];
  rules: Rule[];
  occurrences: Occurrence[];
  reviews: PurchaseReview[];
  weeklyReviews: WeeklyReview[];
  payments: { invoice_id: string; transaction_id: string }[];
  dismissed: Set<string>;
}
