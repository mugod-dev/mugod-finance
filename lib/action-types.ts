export interface ActionResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** O banco recusou porque a fatura já fechou; o formulário pede confirmação explícita. */
  needsClosedConfirm?: boolean;
  suggestion?: {
    suggestedCents: number;
    byPercentCents: number;
    idealRemainingCents: number;
    safeCashCents: number;
    savingsAccountId: string | null;
    fromAccountId: string;
  };
  successCount?: number;
  data?: Record<string, string>;
}

export type Action = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
