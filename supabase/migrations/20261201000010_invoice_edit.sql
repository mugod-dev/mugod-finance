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
