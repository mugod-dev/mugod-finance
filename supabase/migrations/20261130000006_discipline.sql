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
