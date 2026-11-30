# Modelo de dados
Criar migrations SQL versionadas, constraints, índices por user_id/data, RLS em todas as tabelas privadas e testes de isolamento. UUIDs, user_id NOT NULL, created_at/updated_at. FKs compostas ou validação equivalente para impedir referências cruzadas entre usuários. Não guardar número completo de cartão, CVV ou credenciais bancárias.
- profiles/settings: moeda, timezone, metas mínima/ideal, percentual de aporte, horizonte, espera, preferências.
- accounts: nome, tipo corrente/dinheiro/investimento, moeda, saldo inicial em centavos, data inicial, ativo.
- income_sources: nome, cor, ícone, meta mensal opcional, ativo.
- categories: nome, tipo, essencial padrão, ativo.
- cards: nome, limite, limite pessoal, dia fechamento/vencimento, ativo.
- transactions: tipo, status previsto/confirmado, data, valor positivo, conta, categoria, fonte, classificação, descrição, vínculo de operação; constraints por tipo. Transferências e pagamentos devem usar operação atômica com pernas contábeis vinculadas. Definir ledger/postings ou modelo equivalente como fonte única da verdade; não manter saldos independentes sem reconciliação.
- card_purchases: cartão, data, total, categoria, fonte opcional, classificação, número de parcelas, descrição.
- installments: compra, índice, valor, competência, invoice_id; unique compra/índice.
- invoices: cartão, competência, fechamento, vencimento, status; unique cartão/competência.
- invoice_payments: fatura, conta, valor, data, operação vinculada; estornos e ajustes explícitos.
- savings_config: conta caixinha, percentual CDI informado, taxa anual de cenário opcional.
- goals: nome, tipo, valor, prazo; aportes derivados de operações vinculadas, sem dupla contagem.
- budgets: categoria, competência, limite; unique por usuário/categoria/mês.
- recurring_rules e occurrences: frequência, próxima data, tipo, valor, status; chave idempotente.
- purchase_reviews: valor, categoria, necessidade, planejada, decisão, eligible_at, justificativa, compra vinculada opcional.
- weekly_reviews: semana, concluída; notifications: tipo, referência, lida; audit_events: ações relevantes sem segredos.

RLS SELECT/INSERT/UPDATE/DELETE com auth.uid() = user_id e WITH CHECK; RPCs financeiras transacionais com autorização explícita, preferir security invoker. Nunca usar service role no navegador. Criar seed somente para fontes/categorias e nomes dos três cartões/contas sem valores reais. Dados fictícios em modo demo isolado. Documentar setup local, variáveis .env.example e recuperação/exportação. Não aplicar migrations remotas automaticamente.
