-- Apply after schema.sql and location-suggestions.sql.
begin;

alter table public.paths add column if not exists is_closed boolean not null default false;
alter table public.paths add column if not exists step_free boolean;
grant update (is_closed, step_free) on public.paths to authenticated;
drop policy if exists "Administrators manage path status" on public.paths;
create policy "Administrators manage path status" on public.paths for update to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())))
  with check (exists (select 1 from public.admin_users where user_id = (select auth.uid())));

alter table public.location_suggestions add column if not exists published_location_id text references public.locations(id) on delete set null;

create or replace function public.publish_location_suggestion(p_request uuid, p_x double precision, p_y double precision, p_connect_to text, p_category text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  request public.location_suggestions%rowtype;
  anchor public.locations%rowtype;
  new_id text;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then raise exception 'Administrator access required'; end if;
  select * into strict request from public.location_suggestions where id = p_request for update;
  if request.published_location_id is not null then return request.published_location_id; end if;
  if p_x is null or p_y is null or p_x not between 0 and 1000 or p_y not between 0 and 760
    or p_category is null or char_length(trim(p_category)) not between 1 and 60 then
    raise exception 'A map position and category are required';
  end if;
  select * into strict anchor from public.locations where id = p_connect_to for key share;
  new_id := 'suggested-' || request.id;
  insert into public.locations (id, name, category, x, y, width, height, description, floor, building_id, layout_version)
    values (new_id, request.name, trim(p_category), p_x, p_y, 20, 20, request.details, request.floor,
      coalesce(nullif(request.building, ''), new_id), anchor.layout_version);
  insert into public.paths ("from", "to", distance, distance_verified)
    values (anchor.id, new_id, greatest(1, sqrt((anchor.x - p_x)^2 + (anchor.y - p_y)^2)), false);
  update public.location_suggestions set status = 'reviewed', published_location_id = new_id where id = p_request;
  return new_id;
end;
$$;
revoke all on function public.publish_location_suggestion(uuid, double precision, double precision, text, text) from public, anon, authenticated;
grant execute on function public.publish_location_suggestion(uuid, double precision, double precision, text, text) to authenticated;

commit;
