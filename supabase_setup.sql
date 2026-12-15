-- Run in your own Supabase project SQL editor. Never use service_role key in the browser.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 invite_code text not null unique default encode(gen_random_bytes(12),'hex'),
 partner_id uuid references public.profiles(user_id),
 created_at timestamptz not null default now(),
 constraint no_self_pair check(partner_id is distinct from user_id)
);
create table if not exists public.ledgers (
 user_id uuid primary key references auth.users(id) on delete cascade,
 entries jsonb not null default '[]'::jsonb,
 balances jsonb not null default '{"cash":0,"paypay":0}'::jsonb,
 updated_at timestamptz not null default now(),
 constraint entries_array check(jsonb_typeof(entries)='array'),
 constraint balances_object check(jsonb_typeof(balances)='object')
);
alter table public.profiles enable row level security;
alter table public.ledgers enable row level security;
revoke all on public.profiles from anon;
revoke all on public.ledgers from anon;
grant select on public.profiles to authenticated;
grant select,insert,update on public.ledgers to authenticated;
create policy "read own profile" on public.profiles for select to authenticated using(user_id=auth.uid());
create policy "read self or linked partner ledger" on public.ledgers for select to authenticated using (
 user_id=auth.uid() or exists(select 1 from public.profiles p where p.user_id=auth.uid() and p.partner_id=ledgers.user_id)
);
create policy "insert own ledger" on public.ledgers for insert to authenticated with check(user_id=auth.uid());
create policy "update own ledger" on public.ledgers for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create or replace function public.create_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(user_id) values(new.id);
 insert into public.ledgers(user_id) values(new.id);
 return new;
end $$;
drop trigger if exists on_auth_user_created_futari on auth.users;
create trigger on_auth_user_created_futari after insert on auth.users for each row execute function public.create_profile();
-- For existing auth users, backfill profile and ledger.
insert into public.profiles(user_id) select id from auth.users on conflict do nothing;
insert into public.ledgers(user_id) select id from auth.users on conflict do nothing;
create or replace function public.link_partner(invite text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); other uuid; my_partner uuid; other_partner uuid;
begin
 if me is null then raise exception 'Login required'; end if;
 select user_id into other from public.profiles where invite_code=lower(trim(invite));
 if other is null or other=me then raise exception 'Invalid invite code'; end if;
 -- Lock in deterministic order to prevent simultaneous cross-linking races.
 perform 1 from public.profiles where user_id in (me,other) order by user_id for update;
 select partner_id into my_partner from public.profiles where user_id=me;
 select partner_id into other_partner from public.profiles where user_id=other;
 if my_partner is not null or other_partner is not null then raise exception 'One account is already linked'; end if;
 update public.profiles set partner_id=other where user_id=me;
 update public.profiles set partner_id=me where user_id=other;
end $$;
create or replace function public.unlink_partner() returns void language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); other uuid;
begin
 if me is null then raise exception 'Login required'; end if;
 select partner_id into other from public.profiles where user_id=me;
 perform 1 from public.profiles where user_id in (me,other) order by user_id for update;
 update public.profiles set partner_id=null where user_id=me or (user_id=other and partner_id=me);
end $$;
revoke all on function public.link_partner(text) from public,anon;
revoke all on function public.unlink_partner() from public,anon;
grant execute on function public.link_partner(text) to authenticated;
grant execute on function public.unlink_partner() to authenticated;
-- Realtime: add ledgers and profiles to publication if not already present.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ledgers') then
  alter publication supabase_realtime add table public.ledgers;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='profiles') then
  alter publication supabase_realtime add table public.profiles;
 end if;
end $$;
