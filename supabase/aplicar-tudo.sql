-- Mugod Finance: as migrations juntas, para colar UMA vez no Supabase > SQL Editor > New query > Run.
-- Use somente num projeto novo/vazio. A pasta supabase/migrations continua sendo a fonte oficial.

-- ===================== 20261130000001_base.sql =====================
-- Mugod Finance · 0001 · funções utilitárias e configurações do usuário
-- Dinheiro sempre em centavos inteiros (bigint). Datas civis em `date`, instantes em timestamptz (UTC).

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- "Hoje" no fuso oficial do app.
create or replace function public.sp_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  currency text not null default 'BRL' check (currency = 'BRL'),
  timezone text not null default 'America/Sao_Paulo',
  goal_min_cents bigint not null default 50000 check (goal_min_cents >= 0),
  goal_ideal_cents bigint not null default 60000,
  goal_paused boolean not null default false,
  contribution_bps integer not null default 2000 check (contribution_bps between 0 and 10000),
  horizon_days integer check (horizon_days between 1 and 365),
  essential_provision_cents bigint not null default 0 check (essential_provision_cents >= 0),
  impulse_wait_hours integer not null default 48 check (impulse_wait_hours between 1 and 720),
  strict_mode boolean not null default false,
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint settings_goal_order check (goal_ideal_cents >= goal_min_cents)
);

comment on column public.settings.horizon_days is 'Horizonte do dinheiro livre em dias; nulo = até o fim do mês.';
comment on column public.settings.contribution_bps is 'Percentual sugerido de aporte por recebimento, em pontos-base (2000 = 20%).';

create trigger settings_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

-- ===================== 20261130000002_catalog.sql =====================
-- Mugod Finance · 0002 · contas, fontes de renda, categorias, cartões e metas

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null check (kind in ('checking', 'cash', 'savings', 'investment')),
  currency text not null default 'BRL' check (currency = 'BRL'),
  opening_balance_cents bigint not null default 0,
  opening_date date not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);
comment on column public.accounts.opening_balance_cents is 'Saldo no início do dia opening_date. Lançamentos a partir dessa data alteram o saldo.';

create table public.income_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  color text not null default '#35D49A' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'briefcase',
  monthly_target_cents bigint check (monthly_target_cents is null or monthly_target_cents > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  default_classification text not null default 'non_essential'
    check (default_classification in ('essential', 'non_essential', 'impulsive')),
  is_professional boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  limit_cents bigint not null check (limit_cents >= 0),
  personal_limit_cents bigint check (personal_limit_cents is null or personal_limit_cents >= 0),
  limit_adjustment_cents bigint not null default 0,
  closing_day smallint not null check (closing_day between 1 and 31),
  due_day smallint not null check (due_day between 1 and 31),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);
comment on table public.cards is 'Nunca armazenar número completo do cartão, CVV ou credenciais bancárias.';
comment on column public.cards.limit_adjustment_cents is 'Ajuste manual de conciliação do limite disponível (positivo libera, negativo reduz).';

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  target_cents bigint not null check (target_cents > 0),
  deadline date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
comment on table public.goals is 'Metas adicionais. O progresso é derivado de aportes/resgates vinculados (transactions.goal_id), sem saldo próprio.';

create index accounts_user_idx on public.accounts (user_id);
create index income_sources_user_idx on public.income_sources (user_id);
create index categories_user_idx on public.categories (user_id);
create index cards_user_idx on public.cards (user_id);
create index goals_user_idx on public.goals (user_id);

create trigger accounts_updated_at before update on public.accounts for each row execute function public.set_updated_at();
create trigger income_sources_updated_at before update on public.income_sources for each row execute function public.set_updated_at();
create trigger categories_updated_at before update on public.categories for each row execute function public.set_updated_at();
create trigger cards_updated_at before update on public.cards for each row execute function public.set_updated_at();
create trigger goals_updated_at before update on public.goals for each row execute function public.set_updated_at();

-- ===================== 20261130000003_ledger.sql =====================
-- Mugod Finance · 0003 · razão (ledger) de contas
-- Cada linha de transactions é uma operação com suas pernas contábeis implícitas:
--   income/refund/yield  -> +valor em account_id
--   expense/card_payment -> -valor em account_id
--   adjustment           -> direction * valor em account_id
--   transfer             -> -valor em account_id e +valor em to_account_id (as duas pernas na MESMA linha = atômico)
-- O saldo de uma conta é sempre derivado (saldo inicial + pernas confirmadas). Não existe saldo armazenado.

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  kind text not null check (kind in ('income', 'expense')),
  amount_cents bigint not null check (amount_cents > 0),
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  start_on date not null,
  end_on date,
  account_id uuid,
  card_id uuid,
  category_id uuid,
  source_id uuid,
  classification text check (classification in ('essential', 'non_essential', 'impulsive')),
  is_subscription boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (end_on is null or end_on >= start_on),
  check (not (account_id is not null and card_id is not null)),
  check (kind = 'expense' or card_id is null),
  foreign key (account_id, user_id) references public.accounts (id, user_id),
  foreign key (card_id, user_id) references public.cards (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id),
  foreign key (source_id, user_id) references public.income_sources (id, user_id)
);

create table public.occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rule_id uuid not null,
  due_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'done', 'skipped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (rule_id, due_on),
  foreign key (rule_id, user_id) references public.recurring_rules (id, user_id) on delete cascade
);
comment on table public.occurrences is 'Previsões geradas por regra/data (chave única rule_id+due_on). Previsão não é pagamento.';

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense', 'transfer', 'adjustment', 'refund', 'yield', 'card_payment')),
  status text not null default 'confirmed' check (status in ('planned', 'confirmed')),
  occurred_on date not null,
  amount_cents bigint not null check (amount_cents > 0),
  account_id uuid not null,
  to_account_id uuid,
  direction smallint,
  category_id uuid,
  source_id uuid,
  classification text check (classification in ('essential', 'non_essential', 'impulsive')),
  description text check (description is null or length(description) <= 200),
  goal_id uuid,
  refund_of uuid,
  occurrence_id uuid unique,
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, client_request_id),
  constraint tx_transfer_legs check (
    (kind = 'transfer' and to_account_id is not null and to_account_id <> account_id)
    or (kind <> 'transfer' and to_account_id is null)
  ),
  constraint tx_adjustment_direction check (
    (kind = 'adjustment' and direction in (-1, 1)) or (kind <> 'adjustment' and direction is null)
  ),
  constraint tx_expense_classification check (kind <> 'expense' or classification is not null),
  constraint tx_refund_link check (kind = 'refund' or refund_of is null),
  constraint tx_goal_only_transfer check (goal_id is null or kind = 'transfer'),
  constraint tx_payment_confirmed check (kind <> 'card_payment' or status = 'confirmed'),
  constraint tx_yield_confirmed check (kind <> 'yield' or status = 'confirmed'),
  foreign key (account_id, user_id) references public.accounts (id, user_id),
  foreign key (to_account_id, user_id) references public.accounts (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id),
  foreign key (source_id, user_id) references public.income_sources (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id),
  foreign key (refund_of, user_id) references public.transactions (id, user_id),
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete set null (occurrence_id)
);

create index transactions_user_date_idx on public.transactions (user_id, occurred_on desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_to_account_idx on public.transactions (to_account_id) where to_account_id is not null;
create index recurring_rules_user_idx on public.recurring_rules (user_id);
create index occurrences_user_due_idx on public.occurrences (user_id, due_on);

create trigger transactions_updated_at before update on public.transactions for each row execute function public.set_updated_at();
create trigger recurring_rules_updated_at before update on public.recurring_rules for each row execute function public.set_updated_at();
create trigger occurrences_updated_at before update on public.occurrences for each row execute function public.set_updated_at();

-- Regras que dependem de outras linhas: data >= saldo inicial da conta, tipo imutável,
-- pagamento de fatura só via função própria e estorno limitado ao valor original.
create or replace function public.validate_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_opening date;
  v_refunded bigint;
  v_original public.transactions%rowtype;
begin
  if tg_op = 'UPDATE' then
    if new.kind <> old.kind then
      raise exception 'Não é possível mudar o tipo de um lançamento. Exclua e registre de novo.';
    end if;
    if old.kind = 'card_payment' and (
      new.amount_cents <> old.amount_cents or new.account_id <> old.account_id or new.occurred_on <> old.occurred_on
    ) then
      raise exception 'Pagamento de fatura não pode ser editado. Exclua e registre de novo.';
    end if;
  end if;

  select opening_date into v_opening from public.accounts where id = new.account_id;
  if v_opening is not null and new.occurred_on < v_opening then
    raise exception 'A data % é anterior ao saldo inicial da conta (%).', new.occurred_on, v_opening;
  end if;
  if new.to_account_id is not null then
    select opening_date into v_opening from public.accounts where id = new.to_account_id;
    if v_opening is not null and new.occurred_on < v_opening then
      raise exception 'A data % é anterior ao saldo inicial da conta de destino (%).', new.occurred_on, v_opening;
    end if;
  end if;

  if new.kind = 'refund' and new.refund_of is not null then
    select * into v_original from public.transactions where id = new.refund_of;
    if v_original.kind <> 'expense' then
      raise exception 'Estorno só pode ser vinculado a uma despesa.';
    end if;
    select coalesce(sum(amount_cents), 0) into v_refunded
      from public.transactions
      where refund_of = new.refund_of and kind = 'refund' and id <> new.id;
    if v_refunded + new.amount_cents > v_original.amount_cents then
      raise exception 'O estorno ultrapassa o valor da despesa original.';
    end if;
  end if;
  return new;
end;
$$;

create trigger transactions_validate before insert or update on public.transactions
  for each row execute function public.validate_transaction();

create or replace view public.account_balances
with (security_invoker = true)
as
select
  a.id as account_id,
  a.user_id,
  a.name,
  a.kind,
  a.active,
  (a.opening_balance_cents + coalesce((
    select sum(
      case
        when t.account_id = a.id and t.kind in ('income', 'refund', 'yield') then t.amount_cents
        when t.account_id = a.id and t.kind in ('expense', 'card_payment', 'transfer') then -t.amount_cents
        when t.account_id = a.id and t.kind = 'adjustment' then t.direction * t.amount_cents
        when t.to_account_id = a.id and t.kind = 'transfer' then t.amount_cents
        else 0
      end)
    from public.transactions t
    where t.status = 'confirmed' and (t.account_id = a.id or t.to_account_id = a.id)
  ), 0))::bigint as balance_cents
from public.accounts a;

-- ===================== 20261130000004_cards.sql =====================
-- Mugod Finance · 0004 · cartões: compras, parcelas, faturas, pagamentos, estornos e encargos
-- Compra no cartão cria obrigação (parcelas em faturas), não reduz caixa.
-- Pagamento de fatura é uma transação card_payment (reduz caixa e dívida) vinculada em invoice_payments.

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null,
  competence date not null check (extract(day from competence) = 1),
  closing_date date not null,
  due_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, card_id, competence),
  check (due_date >= closing_date),
  foreign key (card_id, user_id) references public.cards (id, user_id)
);
comment on column public.invoices.competence is 'Primeiro dia do mês de fechamento da fatura.';

create table public.card_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null,
  purchased_on date not null,
  total_cents bigint not null check (total_cents > 0),
  installments_count smallint not null check (installments_count between 1 and 48),
  category_id uuid,
  source_id uuid,
  classification text not null default 'non_essential' check (classification in ('essential', 'non_essential', 'impulsive')),
  description text check (description is null or length(description) <= 200),
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, client_request_id),
  foreign key (card_id, user_id) references public.cards (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id),
  foreign key (source_id, user_id) references public.income_sources (id, user_id)
);

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchase_id uuid not null,
  idx smallint not null check (idx >= 1),
  amount_cents bigint not null check (amount_cents > 0),
  competence date not null check (extract(day from competence) = 1),
  invoice_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (purchase_id, idx),
  foreign key (purchase_id, user_id) references public.card_purchases (id, user_id) on delete cascade,
  foreign key (invoice_id, user_id) references public.invoices (id, user_id)
);

create table public.card_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invoice_id uuid not null,
  kind text not null check (kind in ('refund', 'credit', 'interest', 'fee', 'opening')),
  amount_cents bigint not null check (amount_cents > 0),
  purchase_id uuid,
  occurred_on date not null,
  description text check (description is null or length(description) <= 200),
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, client_request_id),
  check (kind <> 'refund' or purchase_id is not null),
  foreign key (invoice_id, user_id) references public.invoices (id, user_id) on delete cascade,
  foreign key (purchase_id, user_id) references public.card_purchases (id, user_id)
);
comment on table public.card_adjustments is 'Lançamentos explícitos na fatura: estorno (vinculado à compra), crédito, juros, tarifa e saldo de abertura informado na configuração inicial.';

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invoice_id uuid not null,
  transaction_id uuid not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (invoice_id, user_id) references public.invoices (id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade
);

create index invoices_user_card_idx on public.invoices (user_id, card_id, competence);
create index card_purchases_user_date_idx on public.card_purchases (user_id, purchased_on desc);
create index installments_invoice_idx on public.installments (invoice_id);
create index installments_user_competence_idx on public.installments (user_id, competence);
create index card_adjustments_invoice_idx on public.card_adjustments (invoice_id);
create index invoice_payments_invoice_idx on public.invoice_payments (invoice_id);

create trigger invoices_updated_at before update on public.invoices for each row execute function public.set_updated_at();
create trigger card_purchases_updated_at before update on public.card_purchases for each row execute function public.set_updated_at();
create trigger installments_updated_at before update on public.installments for each row execute function public.set_updated_at();
create trigger card_adjustments_updated_at before update on public.card_adjustments for each row execute function public.set_updated_at();
create trigger invoice_payments_updated_at before update on public.invoice_payments for each row execute function public.set_updated_at();

-- Quando um pagamento é excluído pela transação, o vínculo cai por cascade. O inverso também:
-- excluir o vínculo apaga a transação, para nunca sobrar pagamento "solto".
create or replace function public.delete_payment_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.transactions where id = old.transaction_id;
  return old;
end;
$$;

create trigger invoice_payments_cleanup after delete on public.invoice_payments
  for each row execute function public.delete_payment_transaction();

create or replace view public.invoice_totals
with (security_invoker = true)
as
select
  i.id as invoice_id,
  i.user_id,
  i.card_id,
  i.competence,
  i.closing_date,
  i.due_date,
  coalesce((select sum(x.amount_cents) from public.installments x where x.invoice_id = i.id), 0)::bigint as charges_cents,
  coalesce((select sum(a.amount_cents) from public.card_adjustments a
            where a.invoice_id = i.id and a.kind in ('interest', 'fee', 'opening')), 0)::bigint as fees_cents,
  coalesce((select sum(a.amount_cents) from public.card_adjustments a
            where a.invoice_id = i.id and a.kind in ('refund', 'credit')), 0)::bigint as credits_cents,
  coalesce((select sum(t.amount_cents) from public.invoice_payments p
            join public.transactions t on t.id = p.transaction_id
            where p.invoice_id = i.id and t.status = 'confirmed'), 0)::bigint as paid_cents
from public.invoices i;

-- ===================== 20261130000005_planning.sql =====================
-- Mugod Finance · 0005 · caixinha e orçamento

create table public.savings_config (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null unique,
  cdi_percent numeric(6, 2) check (cdi_percent is null or (cdi_percent > 0 and cdi_percent <= 1000)),
  cdi_confirmed boolean not null default false,
  scenario_annual_rate_bps integer check (scenario_annual_rate_bps is null or scenario_annual_rate_bps between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade
);
comment on column public.savings_config.cdi_percent is 'Percentual DO CDI informado (ex.: 110 = 110% do CDI ao ano), nunca % ao mês.';
comment on column public.savings_config.scenario_annual_rate_bps is 'Taxa ANUAL bruta hipotética informada pelo usuário para projeção (1250 = 12,50% a.a.). Sem cotação inventada.';

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid not null,
  competence date not null check (extract(day from competence) = 1),
  limit_cents bigint not null check (limit_cents > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, category_id, competence),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade
);

create index budgets_user_competence_idx on public.budgets (user_id, competence);

create trigger savings_config_updated_at before update on public.savings_config for each row execute function public.set_updated_at();
create trigger budgets_updated_at before update on public.budgets for each row execute function public.set_updated_at();

-- ===================== 20261130000006_discipline.sql =====================
-- Mugod Finance · 0006 · disciplina, revisões semanais, notificações internas e auditoria

create table public.purchase_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  description text not null check (length(trim(description)) between 1 and 200),
  amount_cents bigint not null check (amount_cents > 0),
  installments_count smallint not null default 1 check (installments_count between 1 and 48),
  category_id uuid,
  need text not null check (need in ('essential', 'non_essential', 'impulsive')),
  planned boolean not null default false,
  recommendation text not null check (recommendation in ('ok', 'alert', 'avoid', 'wait')),
  decision text not null default 'pending' check (decision in ('pending', 'bought', 'avoided')),
  eligible_at timestamptz,
  justification text check (justification is null or length(justification) <= 500),
  decided_at timestamptz,
  transaction_id uuid,
  card_purchase_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id),
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete set null (transaction_id),
  foreign key (card_purchase_id, user_id) references public.card_purchases (id, user_id) on delete set null (card_purchase_id)
);
comment on table public.purchase_reviews is 'Validador pré-compra e lista de desejos. Compra evitada é métrica comportamental, nunca receita nem saldo.';

create table public.weekly_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  completed_at timestamptz not null default now(),
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, week_start)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (length(kind) <= 40),
  ref_key text not null check (length(ref_key) <= 120),
  read_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, ref_key)
);
comment on table public.notifications is 'Alertas internos são calculados na hora; aqui ficam apenas os que o usuário marcou como lidos.';

create table public.audit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  action text not null check (action in ('insert', 'update', 'delete')),
  entity text not null,
  entity_id uuid,
  created_at timestamptz not null default now()
);
comment on table public.audit_events is 'Registro somente de ação/entidade/id. Sem valores, descrições ou segredos.';

create index purchase_reviews_user_idx on public.purchase_reviews (user_id, created_at desc);
create index audit_events_user_idx on public.audit_events (user_id, created_at desc);

create trigger purchase_reviews_updated_at before update on public.purchase_reviews for each row execute function public.set_updated_at();
create trigger weekly_reviews_updated_at before update on public.weekly_reviews for each row execute function public.set_updated_at();
create trigger notifications_updated_at before update on public.notifications for each row execute function public.set_updated_at();

-- SECURITY DEFINER apenas para conseguir checar auth.users; grava somente ação/entidade/id
-- da própria linha (que já passou pelo RLS) e nunca valores.
create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  -- Só ações diretas do próprio usuário. Sem sessão, ou quando o usuário está sendo excluído
  -- (cascata a partir de auth.users), não há registro.
  if auth.uid() is null
     or auth.uid() <> v_row.user_id
     or current_setting('mugod.deleting_account', true) = 'on'
     or not exists (select 1 from auth.users u where u.id = v_row.user_id) then
    return null;
  end if;
  insert into public.audit_events (user_id, action, entity, entity_id)
  values (v_row.user_id, lower(tg_op), tg_table_name, v_row.id);
  return null;
end;
$$;

create trigger transactions_audit after insert or update or delete on public.transactions for each row execute function public.audit_row();
create trigger card_purchases_audit after insert or update or delete on public.card_purchases for each row execute function public.audit_row();
create trigger card_adjustments_audit after insert or update or delete on public.card_adjustments for each row execute function public.audit_row();
create trigger invoice_payments_audit after insert or delete on public.invoice_payments for each row execute function public.audit_row();
create trigger accounts_audit after insert or update or delete on public.accounts for each row execute function public.audit_row();
create trigger cards_audit after insert or update or delete on public.cards for each row execute function public.audit_row();

-- ===================== 20261130000007_rls.sql =====================
-- Mugod Finance · 0007 · Row Level Security em todas as tabelas privadas
-- Cada usuário só enxerga e altera as próprias linhas: auth.uid() = user_id (USING e WITH CHECK).
-- As FKs compostas (id, user_id) impedem referências cruzadas entre usuários mesmo em inserts diretos.

do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'accounts', 'income_sources', 'categories', 'cards', 'goals',
    'recurring_rules', 'occurrences', 'transactions', 'invoices', 'card_purchases',
    'installments', 'card_adjustments', 'invoice_payments', 'savings_config', 'budgets',
    'purchase_reviews', 'weekly_reviews', 'notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
  end loop;
end;
$$;

-- Auditoria: somente leitura e inserção (via trigger) das próprias linhas; nada de editar ou apagar.
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon;
revoke update, delete on public.audit_events from authenticated;
grant select, insert on public.audit_events to authenticated;
create policy audit_events_select_own on public.audit_events for select to authenticated using ((select auth.uid()) = user_id);
create policy audit_events_insert_own on public.audit_events for insert to authenticated with check ((select auth.uid()) = user_id);

-- Views herdam o RLS das tabelas (security_invoker = true).
revoke all on public.account_balances from anon;
revoke all on public.invoice_totals from anon;
grant select on public.account_balances to authenticated;
grant select on public.invoice_totals to authenticated;

-- ===================== 20261130000008_rpc.sql =====================
-- Mugod Finance · 0008 · funções transacionais (RPC)
-- Todas SECURITY INVOKER (o RLS continua valendo), com search_path vazio e checagem explícita de sessão.
-- Exceção documentada: delete_my_account é SECURITY DEFINER porque precisa apagar o usuário em auth.users;
-- ela só apaga o próprio auth.uid().

create or replace function public.require_uid()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

-- Cria configurações padrão e o catálogo inicial (somente nomes, sem valores financeiros). Idempotente.
create or replace function public.bootstrap_user()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
begin
  insert into public.settings (user_id) values (v_uid) on conflict (user_id) do nothing;

  if not exists (select 1 from public.categories where user_id = v_uid) then
    insert into public.categories (user_id, name, kind, default_classification, is_professional) values
      (v_uid, 'Moradia', 'expense', 'essential', false),
      (v_uid, 'Mercado', 'expense', 'essential', false),
      (v_uid, 'Contas da casa', 'expense', 'essential', false),
      (v_uid, 'Transporte', 'expense', 'essential', false),
      (v_uid, 'Saúde', 'expense', 'essential', false),
      (v_uid, 'Educação', 'expense', 'essential', false),
      (v_uid, 'Impostos e taxas', 'expense', 'essential', false),
      (v_uid, 'Lazer', 'expense', 'non_essential', false),
      (v_uid, 'Restaurantes e delivery', 'expense', 'non_essential', false),
      (v_uid, 'Compras', 'expense', 'non_essential', false),
      (v_uid, 'Assinaturas', 'expense', 'non_essential', false),
      (v_uid, 'Ferramentas e software', 'expense', 'essential', true),
      (v_uid, 'Anúncios e tráfego', 'expense', 'non_essential', true),
      (v_uid, 'Freelancers e terceiros', 'expense', 'non_essential', true),
      (v_uid, 'Outros', 'expense', 'non_essential', false);
  end if;

  if not exists (select 1 from public.income_sources where user_id = v_uid) then
    insert into public.income_sources (user_id, name, color, icon) values
      (v_uid, 'Service XP', '#35D49A', 'briefcase'),
      (v_uid, 'Service Quest', '#60A5FA', 'compass'),
      (v_uid, 'Drop', '#FBBF24', 'package'),
      (v_uid, 'Edição de vídeo', '#F472B6', 'clapperboard'),
      (v_uid, 'Landing Page', '#A78BFA', 'layout'),
      (v_uid, 'YouTube Dark', '#F87171', 'youtube');
  end if;
end;
$$;

-- Configuração inicial: tudo que o usuário informou, numa única transação.
-- p_accounts: [{name, kind, opening_balance_cents, opening_date}]
-- p_cards:    [{name, limit_cents, personal_limit_cents?, closing_day, due_day,
--               opening_invoices?: [{competence, closing_date, due_date, amount_cents}]}]
-- p_savings:  {name, opening_balance_cents, opening_date, cdi_percent?, cdi_confirmed, scenario_annual_rate_bps?} | null
create or replace function public.complete_onboarding(
  p_accounts jsonb,
  p_cards jsonb,
  p_savings jsonb,
  p_goal_min_cents bigint,
  p_goal_ideal_cents bigint,
  p_essential_provision_cents bigint
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_item jsonb;
  v_open jsonb;
  v_card_id uuid;
  v_invoice_id uuid;
  v_account_id uuid;
  v_order integer := 0;
begin
  perform public.bootstrap_user();

  if exists (select 1 from public.settings where user_id = v_uid and onboarded_at is not null) then
    raise exception 'A configuração inicial já foi concluída.';
  end if;
  if jsonb_typeof(p_accounts) <> 'array' or jsonb_array_length(p_accounts) = 0 then
    raise exception 'Informe ao menos uma conta.';
  end if;

  for v_item in select value from jsonb_array_elements(p_accounts) loop
    v_order := v_order + 1;
    insert into public.accounts (user_id, name, kind, opening_balance_cents, opening_date, sort_order)
    values (
      v_uid,
      v_item ->> 'name',
      coalesce(v_item ->> 'kind', 'checking'),
      (v_item ->> 'opening_balance_cents')::bigint,
      (v_item ->> 'opening_date')::date,
      v_order
    );
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_cards, '[]'::jsonb)) loop
    insert into public.cards (user_id, name, limit_cents, personal_limit_cents, closing_day, due_day)
    values (
      v_uid,
      v_item ->> 'name',
      (v_item ->> 'limit_cents')::bigint,
      nullif(v_item ->> 'personal_limit_cents', '')::bigint,
      (v_item ->> 'closing_day')::smallint,
      (v_item ->> 'due_day')::smallint
    )
    returning id into v_card_id;

    for v_open in select value from jsonb_array_elements(coalesce(v_item -> 'opening_invoices', '[]'::jsonb)) loop
      if coalesce((v_open ->> 'amount_cents')::bigint, 0) > 0 then
        insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
        values (v_uid, v_card_id, (v_open ->> 'competence')::date, (v_open ->> 'closing_date')::date, (v_open ->> 'due_date')::date)
        on conflict (user_id, card_id, competence) do nothing;
        select id into v_invoice_id from public.invoices
         where user_id = v_uid and card_id = v_card_id and competence = (v_open ->> 'competence')::date;
        insert into public.card_adjustments (user_id, invoice_id, kind, amount_cents, occurred_on, description)
        values (v_uid, v_invoice_id, 'opening', (v_open ->> 'amount_cents')::bigint, public.sp_today(),
                'Saldo informado na configuração inicial');
      end if;
    end loop;
  end loop;

  if p_savings is not null and jsonb_typeof(p_savings) = 'object' then
    v_order := v_order + 1;
    insert into public.accounts (user_id, name, kind, opening_balance_cents, opening_date, sort_order)
    values (
      v_uid,
      coalesce(nullif(p_savings ->> 'name', ''), 'Caixinha'),
      'savings',
      (p_savings ->> 'opening_balance_cents')::bigint,
      (p_savings ->> 'opening_date')::date,
      v_order
    )
    returning id into v_account_id;
    insert into public.savings_config (user_id, account_id, cdi_percent, cdi_confirmed, scenario_annual_rate_bps)
    values (
      v_uid, v_account_id,
      nullif(p_savings ->> 'cdi_percent', '')::numeric,
      coalesce((p_savings ->> 'cdi_confirmed')::boolean, false),
      nullif(p_savings ->> 'scenario_annual_rate_bps', '')::integer
    );
  end if;

  update public.settings
     set goal_min_cents = p_goal_min_cents,
         goal_ideal_cents = p_goal_ideal_cents,
         essential_provision_cents = p_essential_provision_cents,
         onboarded_at = now()
   where user_id = v_uid;
end;
$$;

-- Compra no cartão (à vista ou parcelada). O plano de parcelas é calculado no app por função pura testada
-- e validado aqui: soma exata, índices 1..n, competência no primeiro dia do mês.
-- p_installments: [{idx, amount_cents, competence, closing_date, due_date}]
create or replace function public.create_card_purchase(
  p_card_id uuid,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments jsonb,
  p_description text default null,
  p_category_id uuid default null,
  p_source_id uuid default null,
  p_classification text default 'non_essential',
  p_client_request_id uuid default null,
  p_allow_closed boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_purchase uuid;
  v_n integer;
  v_sum bigint;
  v_item jsonb;
  v_expected integer := 0;
  v_invoice uuid;
  v_closing date;
  v_competence date;
begin
  if p_client_request_id is not null then
    select id into v_purchase from public.card_purchases
     where user_id = v_uid and client_request_id = p_client_request_id;
    if found then
      return v_purchase;
    end if;
  end if;

  if not exists (select 1 from public.cards where id = p_card_id and user_id = v_uid) then
    raise exception 'Cartão não encontrado.';
  end if;
  if p_total_cents is null or p_total_cents <= 0 then
    raise exception 'O valor da compra deve ser maior que zero.';
  end if;
  if jsonb_typeof(p_installments) <> 'array' then
    raise exception 'Plano de parcelas inválido.';
  end if;
  v_n := jsonb_array_length(p_installments);
  if v_n < 1 or v_n > 48 then
    raise exception 'Número de parcelas deve ficar entre 1 e 48.';
  end if;
  select coalesce(sum((e ->> 'amount_cents')::bigint), 0) into v_sum from jsonb_array_elements(p_installments) e;
  if v_sum <> p_total_cents then
    raise exception 'As parcelas (%) não somam o total da compra (%).', v_sum, p_total_cents;
  end if;

  insert into public.card_purchases (
    user_id, card_id, purchased_on, total_cents, installments_count,
    description, category_id, source_id, classification, client_request_id
  ) values (
    v_uid, p_card_id, p_purchased_on, p_total_cents, v_n,
    nullif(trim(p_description), ''), p_category_id, p_source_id, p_classification, p_client_request_id
  ) returning id into v_purchase;

  for v_item in
    select e from jsonb_array_elements(p_installments) e order by (e ->> 'idx')::integer
  loop
    v_expected := v_expected + 1;
    if (v_item ->> 'idx')::integer <> v_expected then
      raise exception 'Índices de parcela devem ser 1..n sem lacunas.';
    end if;
    v_competence := (v_item ->> 'competence')::date;

    insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
    values (v_uid, p_card_id, v_competence, (v_item ->> 'closing_date')::date, (v_item ->> 'due_date')::date)
    on conflict (user_id, card_id, competence) do nothing;

    select id, closing_date into v_invoice, v_closing
      from public.invoices
     where user_id = v_uid and card_id = p_card_id and competence = v_competence;

    if v_closing <= public.sp_today() and not p_allow_closed then
      raise exception 'A fatura de % já fechou em %. Confirme o lançamento em fatura fechada ou corrija a competência.',
        to_char(v_competence, 'MM/YYYY'), to_char(v_closing, 'DD/MM/YYYY')
        using errcode = 'P0001', hint = 'closed_invoice';
    end if;

    insert into public.installments (user_id, purchase_id, idx, amount_cents, competence, invoice_id)
    values (v_uid, v_purchase, v_expected, (v_item ->> 'amount_cents')::bigint, v_competence, v_invoice);
  end loop;

  return v_purchase;
end;
$$;

-- Exclui uma compra e suas parcelas. Faturas fechadas não mudam silenciosamente: exige confirmação.
create or replace function public.delete_card_purchase(p_purchase_id uuid, p_allow_closed boolean default false)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
begin
  if not exists (select 1 from public.card_purchases where id = p_purchase_id and user_id = v_uid) then
    raise exception 'Compra não encontrada.';
  end if;
  if exists (select 1 from public.card_adjustments where purchase_id = p_purchase_id) then
    raise exception 'Esta compra tem estornos vinculados. Exclua os estornos antes.';
  end if;
  if not p_allow_closed and exists (
    select 1 from public.installments x
      join public.invoices i on i.id = x.invoice_id
     where x.purchase_id = p_purchase_id and i.closing_date <= public.sp_today()
  ) then
    raise exception 'Esta compra tem parcelas em fatura já fechada. Confirme para alterar a fatura fechada.'
      using hint = 'closed_invoice';
  end if;
  delete from public.card_purchases where id = p_purchase_id and user_id = v_uid;
end;
$$;

-- Move uma parcela para outra competência (correção manual de fatura).
create or replace function public.move_installment(
  p_installment_id uuid,
  p_competence date,
  p_closing_date date,
  p_due_date date,
  p_allow_closed boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_card uuid;
  v_old_closing date;
  v_invoice uuid;
  v_closing date;
begin
  select p.card_id, i.closing_date into v_card, v_old_closing
    from public.installments x
    join public.card_purchases p on p.id = x.purchase_id
    join public.invoices i on i.id = x.invoice_id
   where x.id = p_installment_id and x.user_id = v_uid;
  if not found then
    raise exception 'Parcela não encontrada.';
  end if;

  insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
  values (v_uid, v_card, p_competence, p_closing_date, p_due_date)
  on conflict (user_id, card_id, competence) do nothing;
  select id, closing_date into v_invoice, v_closing
    from public.invoices where user_id = v_uid and card_id = v_card and competence = p_competence;

  if not p_allow_closed and (v_closing <= public.sp_today() or v_old_closing <= public.sp_today()) then
    raise exception 'A mudança envolve fatura fechada. Confirme para continuar.' using hint = 'closed_invoice';
  end if;

  update public.installments set competence = p_competence, invoice_id = v_invoice where id = p_installment_id;
end;
$$;

-- Pagamento (parcial ou total) de fatura: sai do caixa, reduz a dívida e NÃO é nova despesa.
create or replace function public.pay_invoice(
  p_invoice_id uuid,
  p_account_id uuid,
  p_amount_cents bigint,
  p_paid_on date,
  p_client_request_id uuid default null,
  p_description text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_tx uuid;
  v_outstanding bigint;
  v_card_name text;
  v_competence date;
begin
  if p_client_request_id is not null then
    select id into v_tx from public.transactions where user_id = v_uid and client_request_id = p_client_request_id;
    if found then
      return v_tx;
    end if;
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'O valor do pagamento deve ser maior que zero.';
  end if;

  -- Trava a fatura para evitar dois pagamentos simultâneos ultrapassando o saldo.
  perform 1 from public.invoices where id = p_invoice_id and user_id = v_uid for update;
  if not found then
    raise exception 'Fatura não encontrada.';
  end if;

  select t.charges_cents + t.fees_cents - t.credits_cents - t.paid_cents, c.name, t.competence
    into v_outstanding, v_card_name, v_competence
    from public.invoice_totals t
    join public.cards c on c.id = t.card_id
   where t.invoice_id = p_invoice_id;

  if p_amount_cents > v_outstanding then
    raise exception 'O pagamento (%) é maior que o saldo em aberto da fatura (%).', p_amount_cents, greatest(v_outstanding, 0);
  end if;

  insert into public.transactions (user_id, kind, status, occurred_on, amount_cents, account_id, description, client_request_id)
  values (
    v_uid, 'card_payment', 'confirmed', p_paid_on, p_amount_cents, p_account_id,
    coalesce(nullif(trim(p_description), ''), 'Pagamento fatura ' || v_card_name || ' ' || to_char(v_competence, 'MM/YYYY')),
    p_client_request_id
  ) returning id into v_tx;

  insert into public.invoice_payments (user_id, invoice_id, transaction_id) values (v_uid, p_invoice_id, v_tx);
  return v_tx;
end;
$$;

-- Estorno (vinculado à compra), crédito, juros ou tarifa lançados explicitamente numa fatura.
create or replace function public.add_card_adjustment(
  p_invoice_id uuid,
  p_kind text,
  p_amount_cents bigint,
  p_occurred_on date,
  p_purchase_id uuid default null,
  p_description text default null,
  p_client_request_id uuid default null,
  p_allow_closed boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_id uuid;
  v_closing date;
  v_card uuid;
  v_total bigint;
  v_refunded bigint;
begin
  if p_client_request_id is not null then
    select id into v_id from public.card_adjustments where user_id = v_uid and client_request_id = p_client_request_id;
    if found then
      return v_id;
    end if;
  end if;
  if p_kind not in ('refund', 'credit', 'interest', 'fee') then
    raise exception 'Tipo de lançamento inválido.';
  end if;

  select closing_date, card_id into v_closing, v_card from public.invoices where id = p_invoice_id and user_id = v_uid;
  if not found then
    raise exception 'Fatura não encontrada.';
  end if;
  if v_closing <= public.sp_today() and not p_allow_closed then
    raise exception 'Esta fatura já fechou. Confirme o lançamento em fatura fechada.' using hint = 'closed_invoice';
  end if;

  if p_kind = 'refund' then
    select total_cents into v_total from public.card_purchases where id = p_purchase_id and card_id = v_card and user_id = v_uid;
    if not found then
      raise exception 'Estorno precisa estar vinculado a uma compra deste cartão.';
    end if;
    select coalesce(sum(amount_cents), 0) into v_refunded from public.card_adjustments
     where purchase_id = p_purchase_id and kind = 'refund';
    if v_refunded + p_amount_cents > v_total then
      raise exception 'O estorno ultrapassa o valor da compra.';
    end if;
  end if;

  insert into public.card_adjustments (user_id, invoice_id, kind, amount_cents, purchase_id, occurred_on, description, client_request_id)
  values (v_uid, p_invoice_id, p_kind, p_amount_cents, p_purchase_id, p_occurred_on, nullif(trim(p_description), ''), p_client_request_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- Garante a fatura de uma competência (usada para lançar encargos em faturas futuras sem compra).
create or replace function public.ensure_invoice(p_card_id uuid, p_competence date, p_closing_date date, p_due_date date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_id uuid;
begin
  if not exists (select 1 from public.cards where id = p_card_id and user_id = v_uid) then
    raise exception 'Cartão não encontrado.';
  end if;
  insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
  values (v_uid, p_card_id, p_competence, p_closing_date, p_due_date)
  on conflict (user_id, card_id, competence) do nothing;
  select id into v_id from public.invoices where user_id = v_uid and card_id = p_card_id and competence = p_competence;
  return v_id;
end;
$$;

-- Exclusão integral da conta do próprio usuário (cascade em todas as tabelas).
create or replace function public.delete_my_account(p_confirmation text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sessão expirada.' using errcode = '28000';
  end if;
  if p_confirmation <> 'EXCLUIR MINHA CONTA' then
    raise exception 'Confirmação incorreta.';
  end if;
  perform set_config('mugod.deleting_account', 'on', true);
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.sp_today(),
  public.require_uid(),
  public.bootstrap_user(),
  public.complete_onboarding(jsonb, jsonb, jsonb, bigint, bigint, bigint),
  public.create_card_purchase(uuid, date, bigint, jsonb, text, uuid, uuid, text, uuid, boolean),
  public.delete_card_purchase(uuid, boolean),
  public.move_installment(uuid, date, date, date, boolean),
  public.pay_invoice(uuid, uuid, bigint, date, uuid, text),
  public.add_card_adjustment(uuid, text, bigint, date, uuid, text, uuid, boolean),
  public.ensure_invoice(uuid, date, date, date),
  public.delete_my_account(text)
to authenticated;

-- ===================== 20261130000009_telegram.sql =====================
-- Mugod Finance · 0009 · robô do Telegram
-- Vincula um chat do Telegram a um usuário (por código temporário gerado dentro do app logado)
-- e permite que o servidor do robô (service role, só no servidor) registre lançamentos em nome desse usuário.

alter table public.settings
  add column telegram_chat_id bigint unique,
  add column telegram_link_code text unique,
  add column telegram_link_expires_at timestamptz;

comment on column public.settings.telegram_chat_id is 'Chat do Telegram vinculado. Só muda pelas funções de vínculo, nunca direto pelo app.';

-- O usuário não pode escrever nos campos do Telegram diretamente (evita vincular o chat de outra pessoa).
revoke insert, update on public.settings from authenticated;
grant insert (user_id) on public.settings to authenticated;
grant update (
  currency, timezone, goal_min_cents, goal_ideal_cents, goal_paused, contribution_bps, horizon_days,
  essential_provision_cents, impulse_wait_hours, strict_mode, theme, onboarded_at
) on public.settings to authenticated;

-- Gera um código de vínculo de 10 caracteres, válido por 15 minutos.
create or replace function public.telegram_new_link_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
begin
  update public.settings
     set telegram_link_code = v_code,
         telegram_link_expires_at = now() + interval '15 minutes'
   where user_id = v_uid;
  if not found then
    raise exception 'Conclua a configuração inicial antes de conectar o Telegram.';
  end if;
  return v_code;
end;
$$;

create or replace function public.telegram_unlink()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
begin
  update public.settings
     set telegram_chat_id = null, telegram_link_code = null, telegram_link_expires_at = null
   where user_id = v_uid;
end;
$$;

-- Mesma regra da compra no cartão, mas recebendo o usuário explicitamente (usada pelo robô).
create or replace function public.create_card_purchase_for(
  p_uid uuid,
  p_card_id uuid,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments jsonb,
  p_description text default null,
  p_category_id uuid default null,
  p_source_id uuid default null,
  p_classification text default 'non_essential',
  p_client_request_id uuid default null,
  p_allow_closed boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_purchase uuid;
  v_n integer;
  v_sum bigint;
  v_item jsonb;
  v_expected integer := 0;
  v_invoice uuid;
  v_closing date;
  v_competence date;
begin
  -- Chamado pelo app (usuário logado só pode agir em nome próprio) ou pelo servidor do robô (service role).
  if v_uid is null or (auth.uid() is not null and auth.uid() <> v_uid) then
    raise exception 'Não autorizado.' using errcode = '42501';
  end if;
  if p_client_request_id is not null then
    select id into v_purchase from public.card_purchases
     where user_id = v_uid and client_request_id = p_client_request_id;
    if found then
      return v_purchase;
    end if;
  end if;

  if not exists (select 1 from public.cards where id = p_card_id and user_id = v_uid) then
    raise exception 'Cartão não encontrado.';
  end if;
  if p_total_cents is null or p_total_cents <= 0 then
    raise exception 'O valor da compra deve ser maior que zero.';
  end if;
  if jsonb_typeof(p_installments) <> 'array' then
    raise exception 'Plano de parcelas inválido.';
  end if;
  v_n := jsonb_array_length(p_installments);
  if v_n < 1 or v_n > 48 then
    raise exception 'Número de parcelas deve ficar entre 1 e 48.';
  end if;
  select coalesce(sum((e ->> 'amount_cents')::bigint), 0) into v_sum from jsonb_array_elements(p_installments) e;
  if v_sum <> p_total_cents then
    raise exception 'As parcelas (%) não somam o total da compra (%).', v_sum, p_total_cents;
  end if;

  insert into public.card_purchases (
    user_id, card_id, purchased_on, total_cents, installments_count,
    description, category_id, source_id, classification, client_request_id
  ) values (
    v_uid, p_card_id, p_purchased_on, p_total_cents, v_n,
    nullif(trim(p_description), ''), p_category_id, p_source_id, p_classification, p_client_request_id
  ) returning id into v_purchase;

  for v_item in
    select e from jsonb_array_elements(p_installments) e order by (e ->> 'idx')::integer
  loop
    v_expected := v_expected + 1;
    if (v_item ->> 'idx')::integer <> v_expected then
      raise exception 'Índices de parcela devem ser 1..n sem lacunas.';
    end if;
    v_competence := (v_item ->> 'competence')::date;

    insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
    values (v_uid, p_card_id, v_competence, (v_item ->> 'closing_date')::date, (v_item ->> 'due_date')::date)
    on conflict (user_id, card_id, competence) do nothing;

    select id, closing_date into v_invoice, v_closing
      from public.invoices
     where user_id = v_uid and card_id = p_card_id and competence = v_competence;

    if v_closing <= public.sp_today() and not p_allow_closed then
      raise exception 'A fatura de % já fechou em %. Confirme o lançamento em fatura fechada ou corrija a competência.',
        to_char(v_competence, 'MM/YYYY'), to_char(v_closing, 'DD/MM/YYYY')
        using errcode = 'P0001', hint = 'closed_invoice';
    end if;

    insert into public.installments (user_id, purchase_id, idx, amount_cents, competence, invoice_id)
    values (v_uid, v_purchase, v_expected, (v_item ->> 'amount_cents')::bigint, v_competence, v_invoice);
  end loop;

  return v_purchase;
end;
$$;

-- A versão do app passa a delegar para a função acima com o próprio usuário logado.
create or replace function public.create_card_purchase(
  p_card_id uuid,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments jsonb,
  p_description text default null,
  p_category_id uuid default null,
  p_source_id uuid default null,
  p_classification text default 'non_essential',
  p_client_request_id uuid default null,
  p_allow_closed boolean default false
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.create_card_purchase_for(
    public.require_uid(), p_card_id, p_purchased_on, p_total_cents, p_installments, p_description,
    p_category_id, p_source_id, p_classification, p_client_request_id, p_allow_closed
  );
$$;

revoke execute on function public.telegram_new_link_code() from public, anon;
revoke execute on function public.telegram_unlink() from public, anon;
revoke execute on function public.create_card_purchase_for(uuid, uuid, date, bigint, jsonb, text, uuid, uuid, text, uuid, boolean) from public, anon;
grant execute on function public.telegram_new_link_code() to authenticated;
grant execute on function public.telegram_unlink() to authenticated;
grant execute on function public.create_card_purchase_for(uuid, uuid, date, bigint, jsonb, text, uuid, uuid, text, uuid, boolean) to authenticated, service_role;
grant execute on function public.sp_today(), public.require_uid() to service_role;

-- ===================== 20261201000010_invoice_edit.sql =====================
-- Mugod Finance · 0010 · corrigir total da fatura, editar compra no cartão e pagar fatura pelo robô

-- Ajustes de conciliação da fatura: não são despesa (só corrigem o saldo da fatura para bater com o banco).
alter table public.card_adjustments drop constraint card_adjustments_kind_check;
alter table public.card_adjustments add constraint card_adjustments_kind_check
  check (kind in ('refund', 'credit', 'interest', 'fee', 'opening', 'adjust_up', 'adjust_down'));

create or replace view public.invoice_totals
with (security_invoker = true)
as
select
  i.id as invoice_id,
  i.user_id,
  i.card_id,
  i.competence,
  i.closing_date,
  i.due_date,
  coalesce((select sum(x.amount_cents) from public.installments x where x.invoice_id = i.id), 0)::bigint as charges_cents,
  coalesce((select sum(a.amount_cents) from public.card_adjustments a
            where a.invoice_id = i.id and a.kind in ('interest', 'fee', 'opening', 'adjust_up')), 0)::bigint as fees_cents,
  coalesce((select sum(a.amount_cents) from public.card_adjustments a
            where a.invoice_id = i.id and a.kind in ('refund', 'credit', 'adjust_down')), 0)::bigint as credits_cents,
  coalesce((select sum(t.amount_cents) from public.invoice_payments p
            join public.transactions t on t.id = p.transaction_id
            where p.invoice_id = i.id and t.status = 'confirmed'), 0)::bigint as paid_cents
from public.invoices i;

-- Define o TOTAL da fatura (ex.: o valor que o banco mostra). Cria um ajuste explícito pela diferença.
create or replace function public.set_invoice_total_for(
  p_uid uuid,
  p_card_id uuid,
  p_competence date,
  p_closing_date date,
  p_due_date date,
  p_target_cents bigint
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_invoice uuid;
  v_total bigint;
  v_diff bigint;
begin
  -- Usuário logado só age em nome próprio; o servidor do robô (service role) informa o usuário.
  if v_uid is null or (auth.uid() is not null and auth.uid() <> v_uid) then
    raise exception 'Não autorizado.' using errcode = '42501';
  end if;
  if p_target_cents is null or p_target_cents < 0 then
    raise exception 'O total da fatura não pode ser negativo.';
  end if;
  if not exists (select 1 from public.cards where id = p_card_id and user_id = v_uid) then
    raise exception 'Cartão não encontrado.';
  end if;
  insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
  values (v_uid, p_card_id, p_competence, p_closing_date, p_due_date)
  on conflict (user_id, card_id, competence) do nothing;
  select id into v_invoice from public.invoices where user_id = v_uid and card_id = p_card_id and competence = p_competence;

  select charges_cents + fees_cents - credits_cents into v_total from public.invoice_totals where invoice_id = v_invoice;
  v_diff := p_target_cents - v_total;
  if v_diff <> 0 then
    insert into public.card_adjustments (user_id, invoice_id, kind, amount_cents, occurred_on, description)
    values (v_uid, v_invoice, case when v_diff > 0 then 'adjust_up' else 'adjust_down' end, abs(v_diff), public.sp_today(),
            'Ajuste para bater com o valor do banco');
  end if;
  return v_diff;
end;
$$;

create or replace function public.set_invoice_total(
  p_card_id uuid, p_competence date, p_closing_date date, p_due_date date, p_target_cents bigint
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select public.set_invoice_total_for(public.require_uid(), p_card_id, p_competence, p_closing_date, p_due_date, p_target_cents);
$$;

-- Corrige valor, parcelas e data de uma compra: troca as parcelas de uma vez (atômico).
create or replace function public.update_card_purchase_for(
  p_uid uuid,
  p_purchase_id uuid,
  p_purchased_on date,
  p_total_cents bigint,
  p_installments jsonb,
  p_allow_closed boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_card uuid;
  v_n integer;
  v_sum bigint;
  v_refunded bigint;
  v_item jsonb;
  v_expected integer := 0;
  v_invoice uuid;
  v_closing date;
  v_competence date;
begin
  -- Usuário logado só age em nome próprio; o servidor do robô (service role) informa o usuário.
  if v_uid is null or (auth.uid() is not null and auth.uid() <> v_uid) then
    raise exception 'Não autorizado.' using errcode = '42501';
  end if;
  select card_id into v_card from public.card_purchases where id = p_purchase_id and user_id = v_uid;
  if not found then
    raise exception 'Compra não encontrada.';
  end if;
  if p_total_cents is null or p_total_cents <= 0 then
    raise exception 'O valor da compra deve ser maior que zero.';
  end if;
  v_n := jsonb_array_length(p_installments);
  if v_n < 1 or v_n > 48 then
    raise exception 'Número de parcelas deve ficar entre 1 e 48.';
  end if;
  select coalesce(sum((e ->> 'amount_cents')::bigint), 0) into v_sum from jsonb_array_elements(p_installments) e;
  if v_sum <> p_total_cents then
    raise exception 'As parcelas (%) não somam o total da compra (%).', v_sum, p_total_cents;
  end if;
  select coalesce(sum(amount_cents), 0) into v_refunded from public.card_adjustments where purchase_id = p_purchase_id and kind = 'refund';
  if p_total_cents < v_refunded then
    raise exception 'O novo valor é menor que os estornos já lançados (%).', v_refunded;
  end if;
  if not p_allow_closed and exists (
    select 1 from public.installments x join public.invoices i on i.id = x.invoice_id
     where x.purchase_id = p_purchase_id and i.closing_date <= public.sp_today()
  ) then
    raise exception 'Esta compra tem parcelas em fatura já fechada. Confirme para alterar a fatura fechada.'
      using hint = 'closed_invoice';
  end if;

  delete from public.installments where purchase_id = p_purchase_id;
  update public.card_purchases
     set purchased_on = p_purchased_on, total_cents = p_total_cents, installments_count = v_n
   where id = p_purchase_id;

  for v_item in select e from jsonb_array_elements(p_installments) e order by (e ->> 'idx')::integer loop
    v_expected := v_expected + 1;
    if (v_item ->> 'idx')::integer <> v_expected then
      raise exception 'Índices de parcela devem ser 1..n sem lacunas.';
    end if;
    v_competence := (v_item ->> 'competence')::date;
    insert into public.invoices (user_id, card_id, competence, closing_date, due_date)
    values (v_uid, v_card, v_competence, (v_item ->> 'closing_date')::date, (v_item ->> 'due_date')::date)
    on conflict (user_id, card_id, competence) do nothing;
    select id, closing_date into v_invoice, v_closing
      from public.invoices where user_id = v_uid and card_id = v_card and competence = v_competence;
    if v_closing <= public.sp_today() and not p_allow_closed then
      raise exception 'A fatura de % já fechou. Confirme para lançar em fatura fechada.', to_char(v_competence, 'MM/YYYY')
        using hint = 'closed_invoice';
    end if;
    insert into public.installments (user_id, purchase_id, idx, amount_cents, competence, invoice_id)
    values (v_uid, p_purchase_id, v_expected, (v_item ->> 'amount_cents')::bigint, v_competence, v_invoice);
  end loop;
end;
$$;

create or replace function public.update_card_purchase(
  p_purchase_id uuid, p_purchased_on date, p_total_cents bigint, p_installments jsonb, p_allow_closed boolean default false
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select public.update_card_purchase_for(public.require_uid(), p_purchase_id, p_purchased_on, p_total_cents, p_installments, p_allow_closed);
$$;

-- Pagamento de fatura informando o usuário (usado pelo robô do Telegram).
create or replace function public.pay_invoice_for(
  p_uid uuid,
  p_invoice_id uuid,
  p_account_id uuid,
  p_amount_cents bigint,
  p_paid_on date,
  p_client_request_id uuid default null,
  p_description text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := p_uid;
  v_tx uuid;
  v_outstanding bigint;
  v_card_name text;
  v_competence date;
begin
  -- Usuário logado só age em nome próprio; o servidor do robô (service role) informa o usuário.
  if v_uid is null or (auth.uid() is not null and auth.uid() <> v_uid) then
    raise exception 'Não autorizado.' using errcode = '42501';
  end if;
  if p_client_request_id is not null then
    select id into v_tx from public.transactions where user_id = v_uid and client_request_id = p_client_request_id;
    if found then
      return v_tx;
    end if;
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'O valor do pagamento deve ser maior que zero.';
  end if;

  -- Trava a fatura para evitar dois pagamentos simultâneos ultrapassando o saldo.
  perform 1 from public.invoices where id = p_invoice_id and user_id = v_uid for update;
  if not found then
    raise exception 'Fatura não encontrada.';
  end if;

  select t.charges_cents + t.fees_cents - t.credits_cents - t.paid_cents, c.name, t.competence
    into v_outstanding, v_card_name, v_competence
    from public.invoice_totals t
    join public.cards c on c.id = t.card_id
   where t.invoice_id = p_invoice_id;

  if p_amount_cents > v_outstanding then
    raise exception 'O pagamento (%) é maior que o saldo em aberto da fatura (%).', p_amount_cents, greatest(v_outstanding, 0);
  end if;

  insert into public.transactions (user_id, kind, status, occurred_on, amount_cents, account_id, description, client_request_id)
  values (
    v_uid, 'card_payment', 'confirmed', p_paid_on, p_amount_cents, p_account_id,
    coalesce(nullif(trim(p_description), ''), 'Pagamento fatura ' || v_card_name || ' ' || to_char(v_competence, 'MM/YYYY')),
    p_client_request_id
  ) returning id into v_tx;

  insert into public.invoice_payments (user_id, invoice_id, transaction_id) values (v_uid, p_invoice_id, v_tx);
  return v_tx;
end;
$$;

revoke execute on function public.set_invoice_total_for(uuid, uuid, date, date, date, bigint) from public, anon;
revoke execute on function public.set_invoice_total(uuid, date, date, date, bigint) from public, anon;
revoke execute on function public.update_card_purchase_for(uuid, uuid, date, bigint, jsonb, boolean) from public, anon;
revoke execute on function public.update_card_purchase(uuid, date, bigint, jsonb, boolean) from public, anon;
revoke execute on function public.pay_invoice_for(uuid, uuid, uuid, bigint, date, uuid, text) from public, anon;
grant execute on function public.set_invoice_total_for(uuid, uuid, date, date, date, bigint) to authenticated, service_role;
grant execute on function public.set_invoice_total(uuid, date, date, date, bigint) to authenticated;
grant execute on function public.update_card_purchase_for(uuid, uuid, date, bigint, jsonb, boolean) to authenticated, service_role;
grant execute on function public.update_card_purchase(uuid, date, bigint, jsonb, boolean) to authenticated;
grant execute on function public.pay_invoice_for(uuid, uuid, uuid, bigint, date, uuid, text) to authenticated, service_role;

