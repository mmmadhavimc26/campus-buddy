-- Apply after schema.sql on each Supabase project that serves this app.
begin;

create table if not exists public.location_suggestions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  building text not null default '' check (char_length(building) <= 120),
  floor text not null default '' check (char_length(floor) <= 100),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'reviewed')),
  created_at timestamptz not null default now()
);

-- Keep legacy requests without pins readable. New visitor requests require a pin below.
alter table public.location_suggestions
  add column if not exists map_x integer,
  add column if not exists map_y integer;
alter table public.location_suggestions drop constraint if exists location_suggestions_pin_bounds;
alter table public.location_suggestions add constraint location_suggestions_pin_bounds check (
  (map_x is null and map_y is null)
  or (map_x is not null and map_y is not null and map_x between 0 and 1000 and map_y between 0 and 760)
);

alter table public.location_suggestions enable row level security;
revoke all on public.location_suggestions from public, anon, authenticated;
grant insert (name, building, floor, details, map_x, map_y) on public.location_suggestions to anon, authenticated;
grant select on public.location_suggestions to authenticated;
grant update (status) on public.location_suggestions to authenticated;

drop policy if exists "Visitors can suggest locations" on public.location_suggestions;
create policy "Visitors can suggest locations" on public.location_suggestions
  for insert to anon, authenticated
  with check (status = 'pending' and map_x is not null and map_y is not null);

drop policy if exists "Administrators can read location suggestions" on public.location_suggestions;
create policy "Administrators can read location suggestions" on public.location_suggestions
  for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())));

drop policy if exists "Administrators can review location suggestions" on public.location_suggestions;
create policy "Administrators can review location suggestions" on public.location_suggestions
  for update to authenticated
  using (status = 'pending' and exists (select 1 from public.admin_users where user_id = (select auth.uid())))
  with check (status = 'reviewed' and exists (select 1 from public.admin_users where user_id = (select auth.uid())));

commit;
