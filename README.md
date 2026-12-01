# Mugod Finance

Aplicativo pessoal e privado de finanças (pt-BR, BRL, America/Sao_Paulo): saldo e dinheiro livre, receitas por fonte,
despesas, cartões e faturas (parcelas, pagamentos, estornos), caixinha e metas, orçamento, disciplina, calendário,
relatórios, assistente por regras locais e PWA.

Stack: Next.js 16 (App Router) · TypeScript estrito · Tailwind 4 · Recharts · Supabase (Postgres + Auth) · Vercel.

## Rodar localmente

Requisitos: Node 20.9+ e um projeto Supabase (o app não guarda nada no navegador).

```bash
npm install
cp .env.example .env.local   # preencha URL e chave publicável do Supabase
npm run dev
```

Sem `.env.local`, o app mostra a tela “Configuração necessária”.

### Modo demonstração (somente local)

Para ver as telas sem Supabase, com dados fictícios e sem salvar nada:

```bash
MUGOD_DEMO=1 npm run dev
```

O modo demo é ignorado automaticamente na Vercel (`VERCEL`/`VERCEL_ENV`).

## Banco de dados (Supabase)

As migrations ficam em `supabase/migrations/` (8 arquivos, aplicar em ordem):

| Arquivo | Conteúdo |
| --- | --- |
| 0001_base | funções utilitárias, `settings` |
| 0002_catalog | contas, fontes, categorias, cartões, metas |
| 0003_ledger | recorrências, ocorrências, `transactions` (razão), view `account_balances` |
| 0004_cards | faturas, compras, parcelas, estornos/juros, pagamentos, view `invoice_totals` |
| 0005_planning | caixinha (`savings_config`), orçamentos |
| 0006_discipline | validador/lista de desejos, revisões semanais, notificações, auditoria |
| 0007_rls | Row Level Security em todas as tabelas (`auth.uid() = user_id`) |
| 0008_rpc | funções transacionais: configuração inicial, compra parcelada, pagamento de fatura, estornos, exclusão da conta |

Como aplicar (escolha um):

- **Painel**: Supabase → SQL Editor → cole e execute cada arquivo, na ordem.
- **CLI**: `supabase link --project-ref <ref>` e `supabase db push`.

Depois, no Supabase → Authentication:

- crie o seu usuário (Users → Add user) e **desative o cadastro público** (Sign In / Providers → Email → “Allow new users to sign up” desligado);
- em URL Configuration, coloque o endereço do site (ex.: `https://mugod-finance.vercel.app`).

O catálogo inicial (categorias, fontes Service XP, Service Quest, Drop, Edição de vídeo, Landing Page, YouTube Dark, e os nomes
Inter/Nubank/Mercado Pago) é criado na primeira configuração do usuário, **sem valores**: saldos, limites, fechamento e
vencimento são sempre informados por você.

## Deploy na Vercel

1. O projeto Vercel deve apontar para este repositório, branch `main`, raiz `.` (pasta com `package.json` e `app/`).
   O `vercel.json` força o framework **Next.js** (o projeto estava como “Other”, por isso dava 404).
2. Vercel → Project → Settings → Environment Variables (Production e Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - **não** defina `NEXT_PUBLIC_ALLOW_SIGNUP` em produção.
3. Faça push para `main` (ou “Redeploy” no painel) e abra o link.

Nunca coloque a service role no app nem na Vercel.

## Robô do Telegram (opcional)

Registre gastos e receitas por mensagem (“gastei 50 no mercado”, “comprei fone 300 em 3x no cartão nubank”,
“recebi 1000 service xp”, “guardei 200 na caixinha”, “quanto posso gastar hoje?”, “desfazer”).
As mensagens são entendidas por regras locais (sem IA externa).

1. No Telegram, fale com **@BotFather** → `/newbot` → escolha nome e usuário → copie o **token**.
2. Supabase → Project Settings → API Keys → copie a **Secret key** (`sb_secret_...`).
3. Vercel → Settings → Environment Variables, tipo **Secret**: `TELEGRAM_BOT_TOKEN` e `SUPABASE_SECRET_KEY`. Faça um novo deploy.
4. Aplique a migration `supabase/migrations/20261130000009_telegram.sql` no SQL Editor (se o banco já tinha as 8 primeiras).
5. No app: Configurações → Telegram → **Conectar Telegram** → “Abrir no Telegram” → Iniciar.

Segurança: o endereço `/api/telegram` só aceita chamadas com o segredo derivado do token; o robô só atende chats
vinculados por código temporário gerado dentro do app logado; a chave secreta do Supabase fica só no servidor e todas as
consultas do robô filtram pelo usuário do chat. Mensagens e respostas passam pelos servidores do Telegram.

## Testes

```bash
npm run lint        # ESLint
npm run typecheck   # TypeScript
npm test            # Vitest: regras financeiras + banco real (PGlite) com RLS e RPCs
npm run build       # build de produção
npm run test:e2e    # Playwright (desktop + mobile) no modo demonstração
```

Fluxo E2E autenticado real (usar projeto/usuário de **teste**): defina no `.env.local` as variáveis do Supabase de teste e
`E2E_EMAIL`/`E2E_PASSWORD` de um usuário novo, e rode `npm run test:e2e`.

## Backup, exportação e recuperação

- Configurações → “Exportar tudo (JSON)”: todos os seus dados (valores em centavos).
- Relatórios → “Exportar CSV” por período (abre no Excel/Planilhas) e “Imprimir / PDF”.
- O Supabase também mantém backups diários do banco (plano conforme o projeto).

## Decisões principais

- Dinheiro em centavos inteiros (`bigint`), sem float. Datas civis em `date`, instantes em UTC.
- `transactions` é o razão: cada linha carrega suas pernas (transferência = saída e entrada na mesma linha, atômica).
  Saldos são sempre derivados (saldo inicial datado + lançamentos confirmados); não existe saldo armazenado.
- Compra no cartão vira parcelas em faturas (obrigação), não reduz caixa. Pagamento de fatura reduz caixa e dívida e
  não é despesa. Faturas fechadas só mudam com confirmação explícita.
- Cálculos em funções puras testadas (`lib/finance/*`). O plano de parcelas é calculado no app e validado no banco.
- Idempotência: cada formulário envia um `client_request_id` único; o banco não duplica.
- Assistente sem IA externa; nenhum dado financeiro é enviado a terceiros. Push não implementado.
