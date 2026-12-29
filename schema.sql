-- Run in Supabase SQL Editor after the owner has signed in once.
create table if not exists public.rt_owner (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.rt_allowed_emails (
  email text primary key,
  added_at timestamptz not null default now()
);
revoke all on public.rt_owner from anon, authenticated;
revoke all on public.rt_allowed_emails from anon, authenticated;
alter table public.rt_owner enable row level security;
alter table public.rt_allowed_emails enable row level security;

create or replace function public.rt_is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.rt_owner where user_id = (select auth.uid()));
$$;
revoke all on function public.rt_is_owner() from public;
grant execute on function public.rt_is_owner() to authenticated;

create or replace function public.rt_my_access()
returns table(allowed boolean, owner boolean)
language plpgsql stable security definer set search_path = '' as $$
declare e text;
begin
  select lower(u.email) into e from auth.users u where u.id = auth.uid();
  return query select
    exists(select 1 from public.rt_allowed_emails a where a.email = e)
      or public.rt_is_owner(),
    public.rt_is_owner();
end;$$;
revoke all on function public.rt_my_access() from public;
grant execute on function public.rt_my_access() to authenticated;

create or replace function public.rt_list_access()
returns table(email text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.rt_is_owner() then raise exception 'Owner only'; end if;
 return query select a.email,a.added_at from public.rt_allowed_emails a order by a.added_at;
end;$$;
revoke all on function public.rt_list_access() from public;
grant execute on function public.rt_list_access() to authenticated;

create or replace function public.rt_add_access(new_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(new_email));
begin
 if not public.rt_is_owner() then raise exception 'Owner only'; end if;
 if e !~ '^[a-z0-9._%+\-]+@gmail\.com$' then raise exception 'Valid Gmail required'; end if;
 if not exists(select 1 from public.rt_allowed_emails where email=e) then
   if (select count(*) from public.rt_allowed_emails) >= 11 then
     raise exception 'Maximum 11 invited Gmail accounts plus owner';
   end if;
   insert into public.rt_allowed_emails(email) values(e);
 end if;
end;$$;
revoke all on function public.rt_add_access(text) from public;
grant execute on function public.rt_add_access(text) to authenticated;

create or replace function public.rt_remove_access(old_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.rt_is_owner() then raise exception 'Owner only'; end if;
 delete from public.rt_allowed_emails where email=lower(trim(old_email));
end;$$;
revoke all on function public.rt_remove_access(text) from public;
grant execute on function public.rt_remove_access(text) to authenticated;

-- AFTER owner signs in, replace the email and run these two commands ONCE:
-- insert into public.rt_owner(user_id)
-- select id from auth.users where lower(email) = 'owner@gmail.com' on conflict do nothing;
-- Never add another owner unless you intentionally want to grant owner privileges.
