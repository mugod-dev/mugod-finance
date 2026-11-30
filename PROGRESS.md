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
