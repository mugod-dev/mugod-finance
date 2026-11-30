import type { Metadata } from "next";
import { Badge, Card, CardTitle, Empty, Money, PageHeader, Table, td, th } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { formatDate, weekStart } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import { computeOverview } from "@/lib/finance/overview";
import { CLASS_LABEL, formOptions } from "@/lib/form-options";
import { DecideReview, ReviewForm, WeeklyReviewForm } from "./discipline-forms";

export const metadata: Metadata = { title: "Disciplina" };

const REC = {
  ok: { label: "Pode seguir", tone: "pos" },
  alert: { label: "Necessária, caixa curto", tone: "warn" },
  avoid: { label: "Não comprar agora", tone: "neg" },
  wait: { label: "Esperar", tone: "info" },
} as const;

export default async function DisciplinaPage() {
  const s = await getSnapshot();
  const o = computeOverview(s);
  const options = formOptions(s);
  const nowIso = new Date().toISOString();
  const pending = s.reviews.filter((r) => r.decision === "pending");
  const decided = s.reviews.filter((r) => r.decision !== "pending").slice(0, 20);
  const thisWeek = weekStart(s.today);
  const doneThisWeek = s.weeklyReviews.some((w) => w.week_start === thisWeek);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Disciplina" subtitle="Ajuda a decidir antes de comprar. Nunca bloqueia o registro de gastos reais nem o seu cartão." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>Validador pré-compra</CardTitle>
          <p className="mb-3 text-sm text-muted">Dinheiro livre agora: <strong className="tabular">{formatMoney(o.free.freeMoneyCents)}</strong>{s.settings.strict_mode && " · modo rigoroso ligado"}</p>
          <ReviewForm options={options} />
        </Card>
        <Card>
          <CardTitle>Score de disciplina do mês</CardTitle>
          {o.score.score === null ? (
            <p className="text-sm text-muted">Dados insuficientes ainda (sem meta, orçamento, faturas vencidas ou semanas encerradas).</p>
          ) : (
            <p className="text-4xl font-semibold tabular">{o.score.score}<span className="text-base text-muted">/100</span></p>
          )}
          <p className="mt-1 text-xs text-muted">Não é score de crédito. Gastos essenciais não penalizam. {o.score.formula}.</p>
          <Table caption="Componentes do score">
            <thead><tr><th className={th}>Item</th><th className={`${th} text-right`}>Peso</th><th className={`${th} text-right`}>Atingido</th><th className={`${th} text-right`}>Pontos</th></tr></thead>
            <tbody>
              {o.score.components.map((c) => (
                <tr key={c.key}>
                  <td className={td}>{c.label}<p className="text-xs text-muted">{c.detail}</p></td>
                  <td className={`${td} tabular text-right`}>{c.weight}</td>
                  <td className={`${td} tabular text-right`}>{c.ratio === null ? "não se aplica" : `${Math.round(c.ratio * 100)}%`}</td>
                  <td className={`${td} tabular text-right`}>{c.points === null ? "—" : c.points.toLocaleString("pt-BR")}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>

      <Card>
        <CardTitle>Lista de desejos e esperas ({pending.length})</CardTitle>
        {pending.length === 0 ? (
          <Empty title="Nada aguardando decisão" />
        ) : (
          <ul className="divide-y divide-line">
            {pending.map((r) => {
              const waiting = r.eligible_at && r.eligible_at > nowIso;
              return (
                <li key={r.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{r.description}</p>
                      <p className="text-xs text-muted">
                        {formatMoney(r.amount_cents)}{r.installments_count > 1 ? ` em ${r.installments_count}x` : ""} · {CLASS_LABEL[r.need]}{r.planned ? " · planejada" : ""} · {formatDate(r.created_at.slice(0, 10))}
                      </p>
                    </div>
                    <Badge tone={REC[r.recommendation].tone}>{REC[r.recommendation].label}</Badge>
                  </div>
                  {waiting ? (
                    <p className="text-sm text-info">Espera até {new Date(r.eligible_at!).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}. Se já comprou, registre mesmo assim.</p>
                  ) : null}
                  <DecideReview id={r.id} needsReason={r.recommendation === "avoid" || r.recommendation === "wait"} waiting={!!waiting} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>Revisão semanal</CardTitle>
          {doneThisWeek ? <p className="text-sm text-pos">✓ Revisão desta semana registrada.</p> : <p className="text-sm text-muted">Confira o extrato, faturas, orçamento e metas. Depois registre aqui.</p>}
          <WeeklyReviewForm done={doneThisWeek} />
          <ul className="mt-3 text-xs text-muted">
            {s.weeklyReviews.slice(0, 6).map((w) => (
              <li key={w.id}>Semana de {formatDate(w.week_start)}{w.notes ? ` · ${w.notes}` : ""}</li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>Decisões recentes</CardTitle>
          <p className="mb-2 text-sm">Evitado no mês: <Money cents={o.avoidedCents} /> <span className="text-muted">(não vira saldo)</span></p>
          {decided.length === 0 ? <Empty title="Nenhuma decisão ainda" /> : (
            <ul className="divide-y divide-line text-sm">
              {decided.map((r) => (
                <li key={r.id} className="py-2">
                  <div className="flex justify-between gap-2"><span>{r.description}</span><Badge tone={r.decision === "avoided" ? "pos" : "muted"}>{r.decision === "avoided" ? "Evitada" : "Comprada"}</Badge></div>
                  <p className="text-xs text-muted">{formatMoney(r.amount_cents)}{r.justification ? ` · “${r.justification}”` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
