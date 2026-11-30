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
