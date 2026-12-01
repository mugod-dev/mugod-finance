import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { Badge, Card, CardTitle, PageHeader, buttonClass } from "@/components/ui";
import { getSnapshot } from "@/lib/data";
import { CLASS_LABEL } from "@/lib/form-options";
import { formatMoney } from "@/lib/finance/money";
import { CategoryForm, DeleteAccountForm, PreferencesForm, SourceForm } from "./settings-forms";
import { TelegramCard } from "./telegram-card";

export const metadata: Metadata = { title: "Configurações" };

export default async function ConfiguracoesPage() {
  const s = await getSnapshot();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Configurações" subtitle={s.email ? `Conectado como ${s.email}` : undefined} />
      <Card>
        <CardTitle>Preferências</CardTitle>
        <PreferencesForm settings={s.settings} />
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle action={<CategoryForm />}>Categorias</CardTitle>
          <ul className="divide-y divide-line">
            {s.categories.filter((c) => c.kind === "expense").map((c) => (
              <li key={c.id} className={`flex items-center justify-between gap-2 py-1.5 text-sm ${c.active ? "" : "opacity-60"}`}>
                <span>{c.name} <span className="text-xs text-muted">· {CLASS_LABEL[c.default_classification]}{c.is_professional ? " · profissional" : ""}{!c.active ? " · inativa" : ""}</span></span>
                <CategoryForm category={c} />
              </li>
            ))}
          </ul>
        </Card>
        <Card id="fontes">
          <CardTitle action={<SourceForm />}>Fontes de renda</CardTitle>
          <ul className="divide-y divide-line">
            {s.sources.map((x) => (
              <li key={x.id} className={`flex items-center justify-between gap-2 py-1.5 text-sm ${x.active ? "" : "opacity-60"}`}>
                <span className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: x.color }} aria-hidden />
                  {x.name}
                  {x.monthly_target_cents ? <span className="text-xs text-muted">meta {formatMoney(x.monthly_target_cents)}/mês</span> : null}
                  {!x.active && <Badge>Inativa</Badge>}
                </span>
                <SourceForm source={x} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>Contas, cartões e metas</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Link href="/contas" className={buttonClass("secondary")}>Contas</Link>
            <Link href="/cartoes" className={buttonClass("secondary")}>Cartões</Link>
            <Link href="/metas" className={buttonClass("secondary")}>Metas</Link>
            <Link href="/caixinha" className={buttonClass("secondary")}>Caixinha</Link>
          </div>
        </Card>
        <Card>
          <CardTitle>Exportação e backup</CardTitle>
          <p className="mb-3 text-sm text-muted">Baixe todos os seus dados (valores em centavos) para guardar ou recuperar depois.</p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/export/json" className={buttonClass("secondary")}>Exportar tudo (JSON)</a>
            <Link href="/relatorios" className={buttonClass("ghost")}>CSV por período</Link>
          </div>
        </Card>
      </div>
      <Card id="telegram">
        <CardTitle>Telegram</CardTitle>
        <TelegramCard
          configured={!!process.env.TELEGRAM_BOT_TOKEN && !!process.env.SUPABASE_SECRET_KEY}
          linked={(s.settings as { telegram_chat_id?: number | null }).telegram_chat_id != null}
        />
      </Card>
      <Card>
        <CardTitle>Privacidade</CardTitle>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Seus dados ficam no seu projeto Supabase, protegidos por Row Level Security: cada usuário só acessa as próprias linhas.</li>
          <li>Nenhum dado financeiro é enviado a terceiros automaticamente. O assistente usa regras locais.</li>
          <li>Se você conectar o Telegram, as mensagens que você manda e as respostas do robô (com valores) passam pelos servidores do Telegram.</li>
          <li>O app não guarda número de cartão, CVV nem senhas de banco, e não se conecta a bancos.</li>
          <li>Nada privado é salvo no cache do navegador para uso offline.</li>
        </ul>
      </Card>
      <Card>
        <CardTitle>Instalar no iPhone</CardTitle>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Abra o endereço do app no Safari.</li>
          <li>Toque em Compartilhar (quadrado com seta para cima).</li>
          <li>Escolha “Adicionar à Tela de Início” e confirme.</li>
        </ol>
        <p className="mt-2 text-sm text-muted">No Android/Chrome: menu ⋮ → “Instalar app”.</p>
      </Card>
      <Card className="border-neg/40">
        <CardTitle>Sair e excluir conta</CardTitle>
        <form action={signOut} className="mb-4">
          <button type="submit" className={buttonClass("secondary")}>Sair</button>
        </form>
        <DeleteAccountForm />
      </Card>
    </div>
  );
}
