import { formatMoney, type Cents } from "./money";
import { splitInstallments } from "./cards";
import type { Classification } from "./types";

export type Recommendation = "ok" | "alert" | "avoid" | "wait";

export interface PurchaseCheckInput {
  amountCents: Cents;
  installments: number;
  need: Classification;
  planned: boolean;
  freeMoneyCents: Cents;
  /** Restante do orçamento da categoria no mês; null quando não há orçamento definido. */
  categoryBudgetRemainingCents: Cents | null;
  strictMode: boolean;
  waitHours: number;
  now: Date;
}

export interface PurchaseCheckResult {
  recommendation: Recommendation;
  reasons: string[];
  totalCents: Cents;
  monthImpactCents: Cents;
  futureCommitmentCents: Cents;
  eligibleAt: Date | null;
  freeMoneyAfterCents: Cents;
}

/**
 * Validador pré-compra.
 * - Essencial: nunca é bloqueado; recebe alerta se o dinheiro livre não cobre.
 * - Não essencial acima do orçamento ou que derruba o dinheiro livre (que já reserva a meta): recomendação de não comprar.
 * - Impulsiva: espera padrão (48h) antes de aprovar. Modo rigoroso estende a espera a não essenciais não planejadas.
 * Avalia o total e o impacto no mês (1ª parcela).
 */
export function checkPurchase(input: PurchaseCheckInput): PurchaseCheckResult {
  const parts = splitInstallments(input.amountCents, input.installments);
  const monthImpact = parts[0];
  const future = input.amountCents - monthImpact;
  const after = input.freeMoneyCents - monthImpact;
  const reasons: string[] = [];
  let recommendation: Recommendation = "ok";
  let eligibleAt: Date | null = null;

  if (input.installments > 1) {
    reasons.push(`Compromete ${formatMoney(future)} nos próximos ${input.installments - 1} meses além de ${formatMoney(monthImpact)} agora.`);
  }

  if (input.need === "essential") {
    if (after < 0) {
      recommendation = "alert";
      reasons.push(`Necessária, mas o dinheiro livre não cobre: faltariam ${formatMoney(-after)}. Reveja outras despesas ou a meta do mês.`);
    } else {
      reasons.push("Despesa essencial: pode seguir.");
    }
  } else {
    const overBudget = input.categoryBudgetRemainingCents !== null && monthImpact > input.categoryBudgetRemainingCents;
    const hurtsGoal = after < 0;
    if (overBudget) {
      reasons.push(`Passa do orçamento da categoria em ${formatMoney(monthImpact - (input.categoryBudgetRemainingCents ?? 0))}.`);
    }
    if (hurtsGoal) {
      reasons.push(`Deixa o dinheiro livre negativo (${formatMoney(after)}) e atrapalha a meta do mês.`);
    }
    if (overBudget || hurtsGoal) recommendation = "avoid";

    const mustWait = input.need === "impulsive" || (input.strictMode && !input.planned);
    if (mustWait) {
      eligibleAt = new Date(input.now.getTime() + input.waitHours * 3_600_000);
      if (recommendation !== "avoid") recommendation = "wait";
      reasons.push(`Espere ${input.waitHours}h antes de decidir. Se ainda fizer sentido depois disso, siga com calma.`);
    }
    if (recommendation === "ok") reasons.push("Cabe no orçamento e não atrapalha a meta.");
  }

  return {
    recommendation,
    reasons,
    totalCents: input.amountCents,
    monthImpactCents: monthImpact,
    futureCommitmentCents: future,
    eligibleAt,
    freeMoneyAfterCents: after,
  };
}

export interface ScoreComponent {
  key: "goal" | "budget" | "invoices" | "reviews";
  label: string;
  weight: number;
  ratio: number | null;
  points: number | null;
  detail: string;
}

export interface ScoreResult {
  score: number | null;
  components: ScoreComponent[];
  applicableWeight: number;
  formula: string;
}

/**
 * Score de disciplina do mês (0–100). NÃO é score de crédito.
 * 40 meta mínima (limitada a 1) · 25 orçamento discricionário · 20 faturas pagas no prazo · 15 revisões semanais.
 * Itens não aplicáveis saem do cálculo e os pesos restantes são normalizados. Gastos essenciais não penalizam.
 */
export function monthlyScore(input: {
  goal: { minCents: Cents; contributedCents: Cents; paused: boolean } | null;
  discretionary: { limitCents: Cents; spentCents: Cents } | null;
  invoices: { dueCount: number; paidOnTimeCount: number } | null;
  reviews: { weeksElapsed: number; completed: number } | null;
}): ScoreResult {
  const components: ScoreComponent[] = [];
  const clamp = (x: number) => Math.max(0, Math.min(1, x));

  const goalApplicable = input.goal && !input.goal.paused && input.goal.minCents > 0;
  const goalRatio = goalApplicable ? clamp(input.goal!.contributedCents / input.goal!.minCents) : null;
  components.push({
    key: "goal",
    label: "Meta mínima de aportes",
    weight: 40,
    ratio: goalRatio,
    points: null,
    detail: goalApplicable
      ? `${formatMoney(Math.max(0, input.goal!.contributedCents))} de ${formatMoney(input.goal!.minCents)}`
      : input.goal?.paused
        ? "Meta pausada neste mês"
        : "Sem meta definida",
  });

  const budgetApplicable = input.discretionary && input.discretionary.limitCents > 0;
  let budgetRatio: number | null = null;
  if (budgetApplicable) {
    const { limitCents, spentCents } = input.discretionary!;
    budgetRatio = spentCents <= limitCents ? 1 : clamp(1 - (spentCents - limitCents) / limitCents);
  }
  components.push({
    key: "budget",
    label: "Orçamento discricionário",
    weight: 25,
    ratio: budgetRatio,
    points: null,
    detail: budgetApplicable
      ? `${formatMoney(input.discretionary!.spentCents)} gastos de ${formatMoney(input.discretionary!.limitCents)}`
      : "Sem orçamento para categorias não essenciais",
  });

  const invApplicable = input.invoices && input.invoices.dueCount > 0;
  components.push({
    key: "invoices",
    label: "Faturas pagas no prazo",
    weight: 20,
    ratio: invApplicable ? clamp(input.invoices!.paidOnTimeCount / input.invoices!.dueCount) : null,
    points: null,
    detail: invApplicable ? `${input.invoices!.paidOnTimeCount} de ${input.invoices!.dueCount}` : "Nenhuma fatura venceu no mês",
  });

  const revApplicable = input.reviews && input.reviews.weeksElapsed > 0;
  components.push({
    key: "reviews",
    label: "Revisões semanais",
    weight: 15,
    ratio: revApplicable ? clamp(input.reviews!.completed / input.reviews!.weeksElapsed) : null,
    points: null,
    detail: revApplicable ? `${input.reviews!.completed} de ${input.reviews!.weeksElapsed} semanas` : "Nenhuma semana encerrada",
  });

  const applicable = components.filter((c) => c.ratio !== null);
  const applicableWeight = applicable.reduce((acc, c) => acc + c.weight, 0);
  for (const c of components) {
    c.points = c.ratio === null || applicableWeight === 0 ? null : Math.round(((c.ratio * c.weight) / applicableWeight) * 1000) / 10;
  }
  const score =
    applicableWeight === 0 ? null : Math.round((applicable.reduce((acc, c) => acc + c.ratio! * c.weight, 0) / applicableWeight) * 100);

  return {
    score,
    components,
    applicableWeight,
    formula: "score = Σ(proporção × peso) ÷ Σ(pesos aplicáveis) × 100",
  };
}
