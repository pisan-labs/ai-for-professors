-- Behaviour of supabase/migrations/0004_admin.sql, run by tests/db/run.sh after every migration has been
-- applied twice. Each check raises when it fails.
\set ON_ERROR_STOP on
\set A  '00000000-0000-0000-0000-00000000000a'
\set B  '00000000-0000-0000-0000-00000000000b'
\set C  '00000000-0000-0000-0000-00000000000c'
\set AD '00000000-0000-0000-0000-0000000000ad'
\set CORE '''{start-here,short-history,how-llms-work}'''

create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAIL: %', what; end if;
  raise notice 'ok   %', what;
end $$;
create or replace function pg_temp.expect_error(stmt text, code text, what text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % (no error)', what;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  if sqlerrm <> code then raise exception 'FAIL: % (got %)', what, sqlerrm; end if;
  raise notice 'ok   %', what;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Start from empty course tables; gallery.sql and progress.sql leave rows behind.
truncate app_ai_for_professors.votes, app_ai_for_professors.reports, app_ai_for_professors.shared_items,
  app_ai_for_professors.share_log, app_ai_for_professors.blocked_links, app_ai_for_professors.module_progress,
  app_ai_for_professors.learners cascade;

-- A has progress (two core passes, one optional pass, a certificate name); B only shared in the gallery;
-- C signed in to another HintWise app and never used this course.
update auth.users set email = 'ann@example.edu', raw_user_meta_data = '{"full_name": "Ann Example"}', last_sign_in_at = '2026-12-15T09:00:00Z' where id = :'A';
update auth.users set email = 'bo.example@example.edu', raw_user_meta_data = '{}', last_sign_in_at = '2026-12-14T09:00:00Z' where id = :'B';
update auth.users set email = 'cy@example.edu', raw_user_meta_data = '{"name": "Cy"}' where id = :'C';
insert into app_ai_for_professors.module_progress (user_id, module, first_visit, last_visit, attempts, best, passed_at, updated_at) values
  (:'A', 'start-here', '2026-12-10T10:00:00Z', '2026-12-10T11:00:00Z', 1, 1, '2026-12-10T11:00:00Z', '2026-12-10T11:00:00Z'),
  (:'A', 'short-history', '2026-12-11T10:00:00Z', '2026-12-11T11:00:00Z', 2, 0.8, '2026-12-11T11:00:00Z', '2026-12-11T11:00:00Z'),
  (:'A', 'how-llms-work', '2026-12-12T10:00:00Z', '2026-12-12T11:00:00Z', 1, 0.4, null, '2026-12-12T11:00:00Z'),
  (:'A', 'practice-app', '2026-12-13T10:00:00Z', '2026-12-13T11:00:00Z', 1, 1, '2026-12-13T11:00:00Z', '2026-12-13T11:00:00Z');
insert into app_ai_for_professors.learners (user_id, cert_name, capstone_done, updated_at) values (:'A', 'Ann Q. Example', true, '2026-12-13T12:00:00Z');
insert into app_ai_for_professors.shared_items (user_id, display_name, title, url, created_at)
  values (:'B', 'Bo from Biology', 'A flashcard deck', 'https://claude.ai/public/artifacts/admin-test-0001', '2026-12-16T08:00:00Z');

-- Not signed in: no way in.
set role anon;
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L)', :CORE), 'permission denied for function admin_learners', 'an anonymous caller cannot run admin_learners');
reset role;

set role authenticated;
-- A request with no person behind it.
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L)', :CORE), 'admin-only', 'a request without a person gets nothing');
-- A signed-in stranger to the course, and a learner who isn't an admin.
select set_config('request.jwt.claim.sub', :'C', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L)', :CORE), 'admin-only', 'a signed-in stranger gets nothing');
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L)', :CORE), 'admin-only', 'a learner who is not an admin gets nothing, not even their own row');

-- An admin.
select set_config('request.jwt.claim.sub', :'AD', false);
select pg_temp.expect_error('select * from app_ai_for_professors.admin_learners(null)', 'bad_core', 'the core list is required');
create temp table seen as select * from app_ai_for_professors.admin_learners(:CORE);
select pg_temp.expect((select count(*) from seen) = 2, 'an admin sees the two people who used this course');
select pg_temp.expect(not exists (select 1 from seen where user_id in (:'C', :'AD')), 'and nobody who only signed in to another HintWise app');
select pg_temp.expect((select display_name = 'Ann Example' and email = 'ann@example.edu' and core_passed = 2 and other_passed = 1
  and capstone_done and cert_name = 'Ann Q. Example' and last_sign_in = '2026-12-15T09:00:00Z'
  and first_seen = '2026-12-10T10:00:00Z' from seen where user_id = :'A'), 'a learner''s name, email, passes (core and other), capstone, certificate name and sign-in');
select pg_temp.expect((select display_name = 'Bo from Biology' and core_passed = 0 and not capstone_done and cert_name is null
  and first_seen = '2026-12-16T08:00:00Z' from seen where user_id = :'B'), 'a gallery sharer with no progress, named by their gallery name');
select pg_temp.expect((select array_agg(user_id order by ord) = array[:'B', :'A']::uuid[] from (select user_id, row_number() over () as ord from app_ai_for_professors.admin_learners(:CORE)) x),
  'newest activity first');
reset role;

-- It reads and never writes: the tables are unchanged by the calls above.
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 4 and (select count(*) from app_ai_for_professors.learners) = 1, 'the admin view changed nothing');
select pg_temp.expect((select p.prosecdef and p.proconfig @> array['search_path=""'] and p.provolatile = 's' from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_ai_for_professors' and p.proname = 'admin_learners'),
  'admin_learners is a stable security definer with an empty search_path');
select pg_temp.expect(not has_function_privilege('anon', 'app_ai_for_professors.admin_learners(text[])', 'execute') and has_function_privilege('authenticated', 'app_ai_for_professors.admin_learners(text[])', 'execute'),
  'execute is granted to authenticated only');
