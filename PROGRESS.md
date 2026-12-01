# Progresso

## 2026-11-30 — Recriação completa a partir da documentação

**Contexto.** O deploy em `mugod-finance.vercel.app` dava 404 porque o repositório `mugod-dev/mugod-finance` (e a Vercel)
tinham apenas os arquivos de documentação: nenhum `package.json`/`app/`, e o projeto Vercel estava com o preset “Other”.
O código do workspace anterior não foi encontrado neste computador, então o app foi reconstruído seguindo
PROJECT.md, BUSINESS_RULES.md, DATABASE.md, DESIGN.md e ROADMAP.md.

### Fases implementadas
- **0** Next.js 16 + TS estrito + Tailwind 4, lockfile, `.env.example`, README, Vitest, Playwright.
- **1** Auth (login; cadastro público desligado por padrão), 8 migrations com RLS e FKs compostas, configuração inicial
  (saldos, limites, fechamento/vencimento, caixinha), layout responsivo (barra inferior no celular, menu lateral no
  computador), contas, categorias, fontes, extrato com busca/filtros, edição e exclusão confirmada.
- **2** Cartões: compras à vista/parceladas (centavos residuais), faturas atual + 12 futuras, pagamento parcial/total,
  estornos vinculados, juros/tarifas lançados, correção manual de competência, proteção de faturas fechadas, conciliação
  manual de conta e de limite.
- **3** Caixinha (aporte/resgate/rendimento efetivo, % do CDI provisório a confirmar, projeção opcional com taxa anual
  informada), metas mínima/ideal + metas com prazo, sugestão de aporte 20%, orçamento por categoria (80%/100%),
  dinheiro livre, orçamento diário, patrimônio.
- **4** Receitas por fonte (participação, média, metas, custos atribuídos, resultado), relatórios caixa x competência,
  comparação mensal, CSV, impressão/PDF, exportação integral JSON.
- **5** Validador pré-compra, espera de 48h, lista de desejos, compras evitadas, score transparente, revisão semanal,
  calendário, recorrências/assinaturas idempotentes, alertas internos.
- **6** Assistente por regras locais, configurações (preferências, categorias, fontes, tema, privacidade, exclusão da
  conta), PWA (manifesto e ícones próprios; sem cache de dados privados), estado offline que bloqueia envios.

### Verificação executada (nesta máquina)
- `npm run lint` ✓ · `npm run typecheck` ✓ · `npm run build` ✓ (21 rotas)
- `npm test` ✓ **65 testes**: regras financeiras (todos os testes obrigatórios do BUSINESS_RULES §9), datas/fevereiro/
  fim de mês, parcelas, faturas, dinheiro livre, sugestão de aporte (R$250 → R$50), validador, score, recorrências, CSV,
  e **banco real em PGlite** com as 8 migrations: RLS (usuário B não lê/altera A; visitante sem acesso), FKs compostas,
  RPCs (compra parcelada, pagamento parcial, idempotência, fatura fechada, estornos), auditoria, exclusão da conta.
- `npm run test:e2e` ✓ **34 testes** Playwright (desktop + Pixel 7) no modo demonstração: todas as páginas abrem sem erro
  e sem rolagem lateral, formulário rápido, assistente, manifesto PWA, cabeçalhos `no-store`/`DENY`.

### Ainda NÃO verificado / pendências reais
- **Supabase real**: migrations não foram aplicadas em nenhum projeto remoto (aguardando autorização e projeto).
  O PGlite simula `auth.uid()`/papéis do Supabase; falta rodar no Supabase de verdade.
- **Fluxo E2E autenticado** (`e2e/auth-flow.spec.ts`) escrito, mas pulado: precisa de Supabase de teste + usuário de teste.
- **Deploy**: código ainda não publicado no GitHub/Vercel (aguardando autorização). `vercel.json` força Next.js.
- Opcionais não implementados (sem fingir): notificações push, IA externa, XLSX, multimoeda, Open Finance.

## 2026-11-30 — Painel editável e robô do Telegram

- **Painel novo** (página inicial): tudo numa tela — dinheiro livre, contas, cartões, metas e caixinha, receitas por fonte,
  gastos por categoria, lançamentos do mês, orçamento, próximas contas e gráfico de 6 meses. Os campos são editáveis com
  um clique (Enter salva, Esc cancela) por uma ação única com lista fechada de campos permitidos (`lib/inline.ts`).
  Editar saldo de conta gera um ajuste explícito (não altera o histórico).
- **Telegram**: migration 0009 (vínculo por código, `create_card_purchase_for` para o servidor do robô, colunas do Telegram
  protegidas contra escrita direta), parser em `lib/telegram/parse.ts`, webhook `/api/telegram`, botão em Configurações.
- Correção: página alargava no celular com a janela “Adicionar” aberta (`overflow-x: clip` + cabeçalhos que quebram linha).

### Verificação executada
- lint ✓ · typecheck ✓ · build ✓ · `npm test` ✓ **79 testes** (inclui parser do Telegram, segredo do webhook, campos
  editáveis e banco: vínculo, permissões e compra pelo robô) · Playwright ✓ **36** (desktop + mobile, modo demonstração).

### Publicado e verificado em produção (2026-11-30)
- Commit a196266 no GitHub → deploy Ready em mugod-finance.vercel.app; variáveis TELEGRAM_BOT_TOKEN e SUPABASE_SECRET_KEY
  como Secret; /api/telegram recusa chamadas sem o segredo (401).
- Usuário conectou o Telegram (@mugod_murillo_bot) pelo app e o robô respondeu.

- Supabase Auth: cadastro público desligado (verificado: “Signups not allowed”) e visitante sem sessão recebe 401.

### Pendências reais
- Trocar o token do robô (/revoke no BotFather) se ainda não foi trocado, pois apareceu num print.
- Edição direto no campo: confirmar no uso real do site (regras e modo demo testados).

## 2026-12-01 — Fatura editável e robô mais esperto

- Migration 0010: ajuste de conciliação da fatura (`adjust_up`/`adjust_down`, não conta como despesa), `set_invoice_total`,
  `update_card_purchase` (troca as parcelas de forma atômica, protege fatura fechada e estornos) e `pay_invoice_for` (robô).
- App: total da fatura editável no Painel e na página do cartão; compra no cartão editável (valor, parcelas, data, mover
  parcela, excluir) direto do Painel; mudar fechamento/vencimento atualiza faturas abertas e futuras; desfazer pagamento na fatura.
- Robô: “paguei a fatura do nubank” (antes virava gasto), transferências, “saldo”, “extrato”, “resumo”, “1 mil”/“2k”,
  débito/pix saem da conta, mais palavras de categoria.
- Verificação: lint ✓ · typecheck ✓ · build ✓ · 90 testes ✓ · Playwright 38 ✓.
