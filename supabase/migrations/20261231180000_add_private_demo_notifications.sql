-- UMBRA FINANCIAL BANKING: private in-app notifications for demo activity
-- Demo-only records. No email, push, payment rail or external communication is enabled.
create table if not exists public.demo_notifications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 transaction_id uuid unique references public.demo_transactions(id) on delete set null,
 notification_type text not null check(notification_type in ('money_in','money_out')),
 title text not null check(length(title)<=120),
 body text not null check(length(body)<=500),
 amount numeric(12,2) not null check(amount>0),
 account_name text not null check(length(account_name)<=120),
 reference text not null default '' check(length(reference)<=80),
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index if not exists demo_notifications_user_created_idx on public.demo_notifications(user_id,created_at desc);
alter table public.demo_notifications enable row level security;
drop policy if exists "Customers read own demo notifications" on public.demo_notifications;
create policy "Customers read own demo notifications" on public.demo_notifications for select to authenticated using(auth.uid()=user_id);
drop policy if exists "Customers mark own demo notifications read" on public.demo_notifications;
create policy "Customers mark own demo notifications read" on public.demo_notifications for update to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
revoke all on public.demo_notifications from anon,authenticated;
grant select on public.demo_notifications to authenticated;
grant update(read_at) on public.demo_notifications to authenticated;
create or replace function public.create_demo_transaction_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_user_id uuid; v_account_name text; v_type text; v_title text; v_body text;
begin
 select a.user_id,a.account_name into v_user_id,v_account_name
 from public.demo_accounts a where a.id=new.account_id;
 if v_user_id is null or coalesce(new.status,'')<>'simulated' then return new; end if;
 v_type:=case when new.transaction_type='credit' then 'money_in' else 'money_out' end;
 v_title:=case when new.transaction_type='credit' then 'Demo money received' else 'Demo money moved' end;
 v_body:=left(coalesce(new.description,'Account activity')||' · '||v_account_name||' · '||coalesce(nullif(new.reference,''),'No reference'),500);
 insert into public.demo_notifications(user_id,transaction_id,notification_type,title,body,amount,account_name,reference)
 values(v_user_id,new.id,v_type,v_title,v_body,new.amount,v_account_name,coalesce(new.reference,''))
 on conflict(transaction_id) do nothing;
 return new;
end $$;
drop trigger if exists demo_transaction_notification on public.demo_transactions;
create trigger demo_transaction_notification after insert on public.demo_transactions
for each row execute function public.create_demo_transaction_notification();
revoke all on function public.create_demo_transaction_notification() from public,anon,authenticated;