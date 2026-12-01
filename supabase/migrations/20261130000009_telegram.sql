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
