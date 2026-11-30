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
