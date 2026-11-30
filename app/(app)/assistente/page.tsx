import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { SUGGESTIONS, answer } from "@/lib/finance/assistant";
import { computeOverview } from "@/lib/finance/overview";

export const metadata: Metadata = { title: "Assistente" };

export default async function AssistentePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const s = await getSnapshot();
  const question = (q ?? "").slice(0, 200);
  const reply = question ? answer(question, s, computeOverview(s)) : null;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Assistente" subtitle="Respostas por regras locais com os seus dados. Nada é enviado para inteligência artificial externa." />
      <Card>
        <form method="get" className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="q" className="sr-only">Pergunta</label>
          <input id="q" name="q" defaultValue={question} maxLength={200} placeholder="Ex.: quanto posso gastar hoje?" className={inputClass} />
          <button type="submit" className={buttonClass("primary")}>Perguntar</button>
        </form>
        {reply && (
          <div className="mt-4 rounded-xl bg-surface-2 p-4" aria-live="polite">
            <p className="text-xs text-muted">Você perguntou: {question}</p>
            <p className="mt-2">{reply}</p>
          </div>
        )}
      </Card>
      <Card>
        <h2 className="mb-3 text-sm font-semibold text-muted">Perguntas que sei responder</h2>
        <ul className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((x) => (
            <li key={x}>
              <Link href={`/assistente?q=${encodeURIComponent(x)}`} className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm hover:border-muted">{x}</Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
