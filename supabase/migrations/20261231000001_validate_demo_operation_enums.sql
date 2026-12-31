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
  if p_direction is null or p_direction not in ('credit','debit') then
    raise exception 'Invalid demo transaction direction' using errcode = '22023';
  end if;
  if p_operation_type is null or p_operation_type not in ('income','transfer','purchase','bill','subscription','friend_transfer','card_purchase','reset') then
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

