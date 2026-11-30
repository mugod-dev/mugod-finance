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
