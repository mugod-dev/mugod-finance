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
