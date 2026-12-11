begin;
create table if not exists public.designer_profiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  location text not null default '' check (length(location)<=120),
  country text not null default '' check (length(country)<=80),
  bio text not null default '' check (length(bio)<=500),
  photo text not null default '' check (length(photo)<=90000 and (photo='' or photo like 'data:image/jpeg;base64,%'))
);
alter table public.designer_profiles enable row level security;
revoke all on public.designer_profiles from public, anon, authenticated;
grant select, insert, update on public.designer_profiles to authenticated;
drop policy if exists own_profile on public.designer_profiles;
create policy own_profile on public.designer_profiles for all to authenticated
using (id=auth.uid()) with check (id=auth.uid());

create or replace function public.delete_my_designer_account(confirmation text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or confirmation is distinct from 'DELETE' then
    raise exception 'Confirmation required';
  end if;
  delete from auth.users where id=auth.uid();
end;
$$;
revoke all on function public.delete_my_designer_account(text) from public, anon;
grant execute on function public.delete_my_designer_account(text) to authenticated;
commit;
