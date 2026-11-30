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
