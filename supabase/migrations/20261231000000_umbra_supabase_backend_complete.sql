alter table public.profiles
  add column if not exists customer_type text not null default 'personal',
  add column if not exists business_name text not null default '',
  add column if not exists country text not null default 'United Kingdom',
  add column if not exists date_of_birth date,
  add column if not exists address text not null default '';

alter table public.profiles
  add constraint profiles_customer_type_check
  check (customer_type in ('personal','business'));

alter table public.demo_accounts
  add constraint demo_accounts_balance_money_check
  check (simulated_balance >= 0 and simulated_balance <= 1000000000 and round(simulated_balance, 2) = simulated_balance);

alter table public.demo_transactions
  add column if not exists operation_type text not null default 'transfer',
  add column if not exists reference text not null default '',
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.demo_transactions
  add constraint demo_transactions_operation_type_check
  check (operation_type in ('income','transfer','purchase','bill','subscription','friend_transfer','card_purchase','reset')),
  add constraint demo_transactions_amount_money_check
  check (amount > 0 and amount <= 100000 and round(amount, 2) = amount),
  add constraint demo_transactions_metadata_object_check
  check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 8192);

create index if not exists demo_accounts_user_created_idx
  on public.demo_accounts (user_id, created_at, id);
create index if not exists demo_transactions_account_created_idx
  on public.demo_transactions (account_id, created_at desc, id);

create table if not exists public.demo_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint demo_workspaces_state_object_check
    check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 131072)
);
alter table public.demo_workspaces enable row level security;
revoke all on public.demo_workspaces from anon, authenticated;
grant select, insert, update on public.demo_workspaces to authenticated;
drop policy if exists "Users can view own demo workspace" on public.demo_workspaces;
create policy "Users can view own demo workspace" on public.demo_workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can insert own demo workspace" on public.demo_workspaces;
create policy "Users can insert own demo workspace" on public.demo_workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own demo workspace" on public.demo_workspaces;
create policy "Users can update own demo workspace" on public.demo_workspaces
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.record_demo_operation(
  p_operation_id uuid,
  p_account_id uuid,
  p_direction text,
  p_amount numeric,
  p_operation_type text,
  p_description text,
  p_reference text default '',
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_account public.demo_accounts%rowtype;
  v_transaction public.demo_transactions%rowtype;
  v_existing public.demo_transactions%rowtype;
  v_amount numeric(12,2);
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_operation_id is null then
    raise exception 'Operation ID is required' using errcode = '22023';
  end if;
  if p_direction not in ('credit','debit') then
    raise exception 'Invalid demo transaction direction' using errcode = '22023';
  end if;
  if p_operation_type not in ('income','transfer','purchase','bill','subscription','friend_transfer','card_purchase','reset') then
    raise exception 'Invalid demo operation type' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 or round(p_amount,2) <> p_amount then
    raise exception 'Amount must be between 0.01 and 100000.00 GBP with two decimal places' using errcode = '22023';
  end if;
  if p_description is null or length(btrim(p_description)) = 0 or length(p_description) > 120 then
    raise exception 'Description must contain 1 to 120 characters' using errcode = '22023';
  end if;
  if coalesce(length(p_reference),0) > 80 then
    raise exception 'Reference must contain no more than 80 characters' using errcode = '22023';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' or octet_length(p_metadata::text) > 8192 then
    raise exception 'Metadata must be a small JSON object' using errcode = '22023';
  end if;
  v_amount := p_amount::numeric(12,2);

  select a.* into v_account
  from public.demo_accounts as a
  where a.id = p_account_id and a.user_id = v_user_id
  for update;
  if not found then
    raise exception 'Demo account not found' using errcode = 'P0002';
  end if;

  select t.* into v_existing
  from public.demo_transactions as t
  where t.id = p_operation_id;
  if found then
    if v_existing.account_id <> p_account_id then
      raise exception 'Operation ID is already used' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'duplicate', true,
      'account_balance', v_account.simulated_balance,
      'transaction', to_jsonb(v_existing)
    );
  end if;

  if p_direction = 'debit' and v_account.simulated_balance < v_amount then
    raise exception 'Insufficient demo balance' using errcode = '23514';
  end if;

  update public.demo_accounts as a
  set simulated_balance = round(
        case when p_direction = 'credit'
          then a.simulated_balance + v_amount
          else a.simulated_balance - v_amount
        end, 2
      )
  where a.id = p_account_id and a.user_id = v_user_id
  returning a.* into v_account;

  insert into public.demo_transactions (
    id, account_id, transaction_type, operation_type, description,
    amount, status, reference, metadata
  ) values (
    p_operation_id, p_account_id, p_direction, p_operation_type,
    btrim(p_description), v_amount, 'simulated',
    coalesce(btrim(p_reference), ''), p_metadata
  )
  returning * into v_transaction;

  return jsonb_build_object(
    'duplicate', false,
    'account_balance', v_account.simulated_balance,
    'transaction', to_jsonb(v_transaction)
  );
end;
$function$;

revoke all on function private.record_demo_operation(uuid, uuid, text, numeric, text, text, text, jsonb) from public, anon;
grant execute on function private.record_demo_operation(uuid, uuid, text, numeric, text, text, text, jsonb) to authenticated;

create or replace function public.record_demo_operation(
  p_operation_id uuid,
  p_account_id uuid,
  p_direction text,
  p_amount numeric,
  p_operation_type text,
  p_description text,
  p_reference text default '',
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language sql
security invoker
set search_path = ''
as $wrapper$
  select private.record_demo_operation(
    p_operation_id, p_account_id, p_direction, p_amount,
    p_operation_type, p_description, p_reference, p_metadata
  );
$wrapper$;
revoke all on function public.record_demo_operation(uuid, uuid, text, numeric, text, text, text, jsonb) from public, anon;
grant execute on function public.record_demo_operation(uuid, uuid, text, numeric, text, text, text, jsonb) to authenticated;

create or replace function public.handle_new_umbra_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (id, full_name, email, customer_type, business_name)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    case when new.raw_user_meta_data ->> 'account_type' = 'business' then 'business' else 'personal' end,
    coalesce(nullif(new.raw_user_meta_data ->> 'business_name', ''), '')
  )
  on conflict (id) do update
    set email = excluded.email;

  insert into public.demo_accounts (user_id, account_name, currency, simulated_balance)
  select new.id, v.account_name, 'GBP', v.simulated_balance
  from (values
    ('Current Account', 2450.75::numeric),
    ('Savings Account', 5200.00::numeric),
    ('Everyday Pot', 385.40::numeric)
  ) as v(account_name, simulated_balance)
  where not exists (
    select 1 from public.demo_accounts as a
    where a.user_id = new.id and a.account_name = v.account_name
  );

  insert into public.demo_workspaces (user_id, state)
  values (new.id, '{}'::jsonb)
  on conflict (user_id) do nothing;

  return new;
end;
$function$;
revoke all on function public.handle_new_umbra_user() from public, anon, authenticated;
