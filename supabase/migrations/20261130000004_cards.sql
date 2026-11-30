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
