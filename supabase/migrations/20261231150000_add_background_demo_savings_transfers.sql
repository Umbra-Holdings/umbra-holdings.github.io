-- UMBRA FINANCIAL BANKING: server-side recurring demo savings transfers
-- Synthetic GBP demo balances only. No real payments or customer funds.
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.demo_recurring_transfers (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 from_account_id uuid not null references public.demo_accounts(id),
 to_account_id uuid not null references public.demo_accounts(id),
 amount numeric(12,2) not null check(amount>0 and amount<=100000),
 frequency text not null check(frequency in ('weekly','monthly')),
 run_day integer not null check(run_day between 0 and 31),
 next_run_at date not null,
 timezone text not null default 'Europe/London',
 reference text not null default '' check(length(reference)<=40),
 active boolean not null default true,
 last_run_at timestamptz,
 last_status text not null default 'scheduled',
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(from_account_id<>to_account_id)
);
create index if not exists demo_recurring_transfers_due_idx on public.demo_recurring_transfers(active,next_run_at) where active;

create table if not exists public.demo_recurring_transfer_runs (
 id uuid primary key default gen_random_uuid(),
 schedule_id uuid not null references public.demo_recurring_transfers(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 scheduled_for date not null,
 amount numeric(12,2) not null,
 status text not null check(status in ('completed','insufficient_funds','failed')),
 failure_reason text,
 processed_at timestamptz not null default now(),
 unique(schedule_id,scheduled_for)
);
alter table public.demo_recurring_transfers enable row level security;
alter table public.demo_recurring_transfer_runs enable row level security;
drop policy if exists "Customers view own recurring transfers" on public.demo_recurring_transfers;
create policy "Customers view own recurring transfers" on public.demo_recurring_transfers for select to authenticated using(auth.uid()=user_id);
drop policy if exists "Customers view own recurring transfer runs" on public.demo_recurring_transfer_runs;
create policy "Customers view own recurring transfer runs" on public.demo_recurring_transfer_runs for select to authenticated using(auth.uid()=user_id);
revoke all on public.demo_recurring_transfers from anon,authenticated;
grant select on public.demo_recurring_transfers to authenticated;
revoke all on public.demo_recurring_transfer_runs from anon,authenticated;
grant select on public.demo_recurring_transfer_runs to authenticated;

create or replace function public.create_demo_recurring_transfer(p_schedule_id uuid,p_from_account_id uuid,p_to_account_id uuid,p_amount numeric,p_frequency text,p_first_run_date date,p_reference text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user_id uuid:=auth.uid(); v_from public.demo_accounts%rowtype; v_to public.demo_accounts%rowtype; v_day integer;
begin
 if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_schedule_id is null then raise exception 'Schedule ID is required'; end if;
 if p_frequency not in ('weekly','monthly') then raise exception 'Choose weekly or monthly frequency'; end if;
 if p_first_run_date is null or p_first_run_date<(now() at time zone 'Europe/London')::date then raise exception 'Choose today or a future date'; end if;
 if p_amount is null or p_amount<=0 or p_amount>100000 or round(p_amount,2)<>p_amount then raise exception 'Amount must be between £0.01 and £100,000.00'; end if;
 if length(coalesce(p_reference,''))>40 then raise exception 'Reference must be 40 characters or fewer'; end if;
 select * into v_from from public.demo_accounts where id=p_from_account_id and user_id=v_user_id;
 if not found then raise exception 'Current Account not found'; end if;
 select * into v_to from public.demo_accounts where id=p_to_account_id and user_id=v_user_id;
 if not found then raise exception 'Savings Account not found'; end if;
 if v_from.account_name<>'Current Account' or v_to.account_name<>'Savings Account' or v_from.currency<>'GBP' or v_to.currency<>'GBP' then raise exception 'Automatic savings transfers must move from your GBP Current Account to your GBP Savings Account'; end if;
 if v_from.simulated_balance<p_amount then raise exception 'Your current demo balance is below the scheduled amount'; end if;
 v_day:=case when p_frequency='weekly' then extract(dow from p_first_run_date)::integer else extract(day from p_first_run_date)::integer end;
 insert into public.demo_recurring_transfers(id,user_id,from_account_id,to_account_id,amount,frequency,run_day,next_run_at,timezone,reference)
 values(p_schedule_id,v_user_id,p_from_account_id,p_to_account_id,p_amount::numeric(12,2),p_frequency,v_day,p_first_run_date,'Europe/London',coalesce(btrim(p_reference),'')); 
 return jsonb_build_object('id',p_schedule_id,'frequency',p_frequency,'next_run_at',p_first_run_date,'amount',p_amount);
end $$;

create or replace function public.set_demo_recurring_transfer_active(p_schedule_id uuid,p_active boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user_id uuid:=auth.uid(); v_row public.demo_recurring_transfers%rowtype;
begin
 if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 update public.demo_recurring_transfers set active=p_active,updated_at=now(),last_status=case when p_active then 'scheduled' else 'paused' end
 where id=p_schedule_id and user_id=v_user_id returning * into v_row;
 if not found then raise exception 'Automatic transfer not found'; end if;
 return jsonb_build_object('id',v_row.id,'active',v_row.active,'next_run_at',v_row.next_run_at);
end $$;

create or replace function public.process_due_demo_recurring_transfers()
returns integer language plpgsql security definer set search_path='' as $$
declare v_schedule public.demo_recurring_transfers%rowtype; v_from public.demo_accounts%rowtype; v_to public.demo_accounts%rowtype;
 v_today date; v_next date; v_processed integer:=0; v_run_id uuid; v_error text;
begin
 for v_schedule in
  select * from public.demo_recurring_transfers where active and next_run_at<=(now() at time zone 'Europe/London')::date
  order by next_run_at,created_at for update skip locked limit 100
 loop
  v_today:=v_schedule.next_run_at; v_run_id:=gen_random_uuid();
  begin
   perform a.id from public.demo_accounts a where a.id in(v_schedule.from_account_id,v_schedule.to_account_id) order by a.id for update;
   select * into v_from from public.demo_accounts where id=v_schedule.from_account_id and user_id=v_schedule.user_id;
   select * into v_to from public.demo_accounts where id=v_schedule.to_account_id and user_id=v_schedule.user_id;
   if v_from.id is null or v_to.id is null then raise exception 'A linked demo account no longer exists'; end if;
   if v_from.currency<>'GBP' or v_to.currency<>'GBP' then raise exception 'Only GBP demo transfers are supported'; end if;
   if v_from.simulated_balance<v_schedule.amount then
    insert into public.demo_recurring_transfer_runs(id,schedule_id,user_id,scheduled_for,amount,status,failure_reason)
    values(v_run_id,v_schedule.id,v_schedule.user_id,v_today,v_schedule.amount,'insufficient_funds','Insufficient Current Account demo balance');
    update public.demo_recurring_transfers set last_run_at=now(),last_status='insufficient_funds',last_error='Insufficient Current Account demo balance',updated_at=now() where id=v_schedule.id;
   else
    insert into public.demo_recurring_transfer_runs(id,schedule_id,user_id,scheduled_for,amount,status)
    values(v_run_id,v_schedule.id,v_schedule.user_id,v_today,v_schedule.amount,'completed');
    update public.demo_accounts set simulated_balance=round(simulated_balance-v_schedule.amount,2) where id=v_from.id returning * into v_from;
    update public.demo_accounts set simulated_balance=round(simulated_balance+v_schedule.amount,2) where id=v_to.id returning * into v_to;
    insert into public.demo_transactions(id,account_id,transaction_type,operation_type,description,amount,status,reference,metadata)
    values(gen_random_uuid(),v_from.id,'debit','transfer','Automatic savings transfer to Savings Account',v_schedule.amount,'simulated',v_schedule.reference,jsonb_build_object('recurring_schedule_id',v_schedule.id,'scheduled_for',v_today,'direction','out'));
    insert into public.demo_transactions(id,account_id,transaction_type,operation_type,description,amount,status,reference,metadata)
    values(gen_random_uuid(),v_to.id,'credit','transfer','Automatic savings transfer from Current Account',v_schedule.amount,'simulated',v_schedule.reference,jsonb_build_object('recurring_schedule_id',v_schedule.id,'scheduled_for',v_today,'direction','in'));
    update public.demo_recurring_transfers set last_run_at=now(),last_status='completed',last_error=null,updated_at=now() where id=v_schedule.id;
   end if;
   if v_schedule.frequency='weekly' then v_next:=v_today+7;
   else v_next:=(date_trunc('month',v_today::timestamp)+interval '1 month')::date;
    v_next:=v_next+(least(v_schedule.run_day,extract(day from (v_next+interval '1 month - 1 day'))::integer)-1);
   end if;
   update public.demo_recurring_transfers set next_run_at=v_next,updated_at=now() where id=v_schedule.id;
   v_processed:=v_processed+1;
  exception when others then
   v_error:=left(sqlerrm,500);
   insert into public.demo_recurring_transfer_runs(schedule_id,user_id,scheduled_for,amount,status,failure_reason)
   values(v_schedule.id,v_schedule.user_id,v_today,v_schedule.amount,'failed',v_error) on conflict(schedule_id,scheduled_for) do nothing;
   if v_schedule.frequency='weekly' then v_next:=v_today+7;
   else v_next:=(date_trunc('month',v_today::timestamp)+interval '1 month')::date;
    v_next:=v_next+(least(v_schedule.run_day,extract(day from (v_next+interval '1 month - 1 day'))::integer)-1);
   end if;
   update public.demo_recurring_transfers set last_run_at=now(),last_status='failed',last_error=v_error,next_run_at=v_next,updated_at=now() where id=v_schedule.id;
   v_processed:=v_processed+1;
  end;
 end loop;
 return v_processed;
end $$;

revoke all on function public.create_demo_recurring_transfer(uuid,uuid,uuid,numeric,text,date,text) from public,anon;
grant execute on function public.create_demo_recurring_transfer(uuid,uuid,uuid,numeric,text,date,text) to authenticated;
revoke all on function public.set_demo_recurring_transfer_active(uuid,boolean) from public,anon;
grant execute on function public.set_demo_recurring_transfer_active(uuid,boolean) to authenticated;
revoke all on function public.process_due_demo_recurring_transfers() from public,anon,authenticated;
do $$ begin
 if exists(select 1 from cron.job where jobname='umbra-process-demo-recurring-transfers') then perform cron.unschedule('umbra-process-demo-recurring-transfers'); end if;
 perform cron.schedule('umbra-process-demo-recurring-transfers','* * * * *','select public.process_due_demo_recurring_transfers();');
end $$;
