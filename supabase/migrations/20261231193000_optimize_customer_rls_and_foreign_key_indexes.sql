-- Applied to Supabase project dlzetcuuflxcsccjsgkz.
-- Cache auth.uid() once per statement in customer-scoped RLS policies.
drop policy if exists "Users can view own demo accounts" on public.demo_accounts;
create policy "Users can view own demo accounts" on public.demo_accounts for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can view own demo transactions" on public.demo_transactions;
create policy "Users can view own demo transactions" on public.demo_transactions for select to authenticated using (exists (select 1 from public.demo_accounts a where a.id = demo_transactions.account_id and a.user_id = (select auth.uid())));
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "Customers view own recurring transfers" on public.demo_recurring_transfers;
create policy "Customers view own recurring transfers" on public.demo_recurring_transfers for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Customers view own recurring transfer runs" on public.demo_recurring_transfer_runs;
create policy "Customers view own recurring transfer runs" on public.demo_recurring_transfer_runs for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Customers read own demo notifications" on public.demo_notifications;
create policy "Customers read own demo notifications" on public.demo_notifications for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Customers mark own demo notifications read" on public.demo_notifications;
create policy "Customers mark own demo notifications read" on public.demo_notifications for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Cover unindexed foreign keys reported by Supabase's performance advisor.
create index if not exists demo_internal_transfers_from_account_id_idx on public.demo_internal_transfers(from_account_id);
create index if not exists demo_internal_transfers_to_account_id_idx on public.demo_internal_transfers(to_account_id);
create index if not exists demo_internal_transfers_user_id_idx on public.demo_internal_transfers(user_id);
create index if not exists demo_recurring_transfer_runs_user_id_idx on public.demo_recurring_transfer_runs(user_id);
create index if not exists demo_recurring_transfers_from_account_id_idx on public.demo_recurring_transfers(from_account_id);
create index if not exists demo_recurring_transfers_to_account_id_idx on public.demo_recurring_transfers(to_account_id);
create index if not exists demo_recurring_transfers_user_id_idx on public.demo_recurring_transfers(user_id);
