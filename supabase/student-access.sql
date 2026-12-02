-- Apply after schema.sql. Only trusted SQL administrators manage this domain list.
begin;
create table if not exists public.student_email_domains (
  domain text primary key check (
    domain = lower(trim(domain)) and domain ~ '^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$'
  )
);
alter table public.student_email_domains enable row level security;
revoke all on public.student_email_domains from public, anon, authenticated;
insert into public.student_email_domains(domain) values ('mc.vjti.ac.in') on conflict do nothing;

-- Read only the calling user's verified Auth email, never user-editable metadata.
-- An institutional email establishes account type, not current enrollment status.
create or replace function public.current_account_type()
returns text language sql stable security definer set search_path = '' as $$
  select case when exists (
    select 1 from auth.users u
    join public.student_email_domains d on d.domain = lower(split_part(u.email, '@', 2))
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  ) then 'student' else 'visitor' end;
$$;
revoke all on function public.current_account_type() from public, anon, authenticated;
grant execute on function public.current_account_type() to authenticated;
commit;
