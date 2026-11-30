import type { Cents } from "./money";
import type { ISODate } from "./dates";

export type AccountKind = "checking" | "cash" | "savings" | "investment";
export type TxKind = "income" | "expense" | "transfer" | "adjustment" | "refund" | "yield" | "card_payment";
export type TxStatus = "planned" | "confirmed";
export type Classification = "essential" | "non_essential" | "impulsive";

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  opening_balance_cents: Cents;
  opening_date: ISODate;
  active: boolean;
}

export interface Tx {
  id: string;
  kind: TxKind;
  status: TxStatus;
  occurred_on: ISODate;
  amount_cents: Cents;
  account_id: string;
  to_account_id?: string | null;
  direction?: number | null;
  category_id?: string | null;
  source_id?: string | null;
  classification?: Classification | null;
  description?: string | null;
  goal_id?: string | null;
  refund_of?: string | null;
  occurrence_id?: string | null;
}

export interface InvoiceTotals {
  invoice_id: string;
  card_id: string;
  competence: ISODate;
  closing_date: ISODate;
  due_date: ISODate;
  charges_cents: Cents;
  fees_cents: Cents;
  credits_cents: Cents;
  paid_cents: Cents;
}

export interface Card {
  id: string;
  name: string;
  limit_cents: Cents;
  personal_limit_cents: Cents | null;
  limit_adjustment_cents: Cents;
  closing_day: number;
  due_day: number;
  active: boolean;
}

export interface InstallmentRow {
  id?: string;
  purchase_id: string;
  idx: number;
  amount_cents: Cents;
  competence: ISODate;
  invoice_id: string;
  classification: Classification;
  category_id: string | null;
  source_id: string | null;
  purchased_on: ISODate;
}

export interface Settings {
  goal_min_cents: Cents;
  goal_ideal_cents: Cents;
  goal_paused: boolean;
  contribution_bps: number;
  horizon_days: number | null;
  essential_provision_cents: Cents;
  impulse_wait_hours: number;
  strict_mode: boolean;
}
