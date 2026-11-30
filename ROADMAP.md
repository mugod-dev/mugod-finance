# Roadmap executável
0. Inspecionar repositório, preservar arquivos existentes, criar app se vazio. Configurar dependências, scripts, env example, README, testes unitários e E2E. Registrar decisões.
1. Auth, migrations/RLS, onboarding, layout responsivo, contas, categorias, fontes e transações persistentes. Dashboard com dados reais do usuário. Testar isolamento e CRUD.
2. Cartões, parcelas, faturas, pagamentos, estornos e conciliação. Testar regras financeiras e datas.
3. Caixinha, metas, sugestão de aporte, orçamento, caixa livre e patrimônio. Testar dupla contagem e déficit.
4. Fontes de renda detalhadas, custos, filtros, relatórios, CSV, impressão/PDF.
5. Disciplina, lista de espera, compras evitadas, score, calendário, assinaturas, recorrências, alertas internos.
6. Assistente determinístico, configurações, exportação, PWA, acessibilidade, testes E2E e documentação de deploy. Push, IA externa, XLSX, multimoeda e Open Finance são opcionais posteriores; não fingir integração.

A cada fase: implementar, rodar lint/typecheck/test/build, corrigir falhas, atualizar PROGRESS.md. Continuar fases viáveis sem esperar aprovação, mas não realizar ações externas irreversíveis. Se faltar credencial, usar Supabase local se disponível ou testes isolados e documentar exatamente o que falta. Não substituir persistência por localStorage em produção. Entregar instruções de setup e lista de pendências reais. Critério final: usuário consegue registrar receita, despesa, compra parcelada, pagamento, aporte e consultar resultados consistentes após reload; fluxos testados em viewport mobile e desktop.
