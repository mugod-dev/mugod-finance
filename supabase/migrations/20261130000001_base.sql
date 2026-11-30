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
