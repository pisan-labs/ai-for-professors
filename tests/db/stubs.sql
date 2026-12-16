-- Stand-ins for what the shared HintWise database already has (Supabase's auth
-- schema and roles, platform.admins, platform.llm_apps), so the migration can
-- be applied to a scratch PostgreSQL. Never applied anywhere real.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
-- The columns of Supabase's auth.users that 0004's admin view reads.
alter table auth.users add column if not exists email text, add column if not exists raw_user_meta_data jsonb, add column if not exists last_sign_in_at timestamptz;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create schema if not exists platform;
create table if not exists platform.admins (user_id uuid primary key references auth.users(id));
create table if not exists platform.llm_apps (slug text primary key, enabled boolean not null default true);
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d'),
  ('00000000-0000-0000-0000-0000000000ad') on conflict do nothing;
insert into platform.admins values ('00000000-0000-0000-0000-0000000000ad') on conflict do nothing;
