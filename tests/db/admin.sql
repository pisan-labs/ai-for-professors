-- Behaviour of supabase/migrations/0004_admin.sql, run by tests/db/run.sh after every migration has been
-- applied twice. Each check raises when it fails.
\set ON_ERROR_STOP on
\set A  '00000000-0000-0000-0000-00000000000a'
\set B  '00000000-0000-0000-0000-00000000000b'
\set C  '00000000-0000-0000-0000-00000000000c'
\set D  '00000000-0000-0000-0000-00000000000d'
\set AD '00000000-0000-0000-0000-0000000000ad'
-- A three-module stand-in for the 20 core modules, and one optional (Part 6) module.
\set CORE '''{start-here,short-history,how-llms-work}'''
\set OPT '''{practice-app}'''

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

-- A: two core passes, one optional pass, a pass of a made-up slug, the capstone and a certificate name; signed in
-- to some HintWise app after their last visit here. B: only shared in the gallery. D: passed all three core
-- modules, no capstone, and their browser sent visit times in 1970 and 2099. C signed in to another HintWise app and never
-- used this course.
update auth.users set email = 'ann@example.edu', raw_user_meta_data = '{"full_name": "Ann Example"}', last_sign_in_at = '2026-12-16T09:30:00Z' where id = :'A';
update auth.users set email = 'bo.example@example.edu', raw_user_meta_data = '{}', last_sign_in_at = '2026-12-14T09:00:00Z' where id = :'B';
update auth.users set email = 'cy@example.edu', raw_user_meta_data = '{"name": "Cy"}', last_sign_in_at = '2026-12-16T10:00:00Z' where id = :'C';
update auth.users set email = 'dee@example.edu', raw_user_meta_data = '{"name": "Dee"}' where id = :'D';
insert into app_ai_for_professors.module_progress (user_id, module, first_visit, last_visit, attempts, best, passed_at, updated_at) values
  (:'A', 'start-here', '2026-12-16T01:00:00Z', '2026-12-16T01:30:00Z', 1, 1, '2026-12-16T01:30:00Z', '2026-12-16T01:30:00Z'),
  (:'A', 'short-history', '2026-12-16T02:00:00Z', '2026-12-16T02:30:00Z', 2, 0.8, '2026-12-16T02:30:00Z', '2026-12-16T02:30:00Z'),
  (:'A', 'how-llms-work', '2026-12-16T03:00:00Z', '2026-12-16T03:30:00Z', 1, 0.4, null, '2026-12-16T03:30:00Z'),
  (:'A', 'practice-app', '2026-12-16T04:00:00Z', '2026-12-16T04:30:00Z', 1, 1, '2026-12-16T04:30:00Z', '2026-12-16T04:30:00Z'),
  (:'A', 'made-up', '2026-12-16T04:00:00Z', '2026-12-16T04:30:00Z', 1, 1, '2026-12-16T04:30:00Z', '2026-12-16T04:30:00Z'),
  (:'D', 'start-here', '1970-01-01T00:00:00Z', '2099-01-02T00:00:00Z', 1, 1, '2026-12-16T00:30:00Z', '2026-12-16T00:30:00Z'),
  (:'D', 'short-history', '2099-01-01T00:00:00Z', '2099-01-02T00:00:00Z', 1, 1, '2026-12-16T00:30:00Z', '2026-12-16T00:30:00Z'),
  (:'D', 'how-llms-work', '2099-01-01T00:00:00Z', '2099-01-02T00:00:00Z', 1, 1, '2026-12-16T00:30:00Z', '2026-12-16T00:30:00Z');
insert into app_ai_for_professors.learners (user_id, cert_name, capstone_done, updated_at) values (:'A', 'Ann Q. Example', true, '2026-12-16T05:00:00Z');
insert into app_ai_for_professors.shared_items (user_id, display_name, title, url, created_at)
  values (:'B', 'Bo from Biology', 'A flashcard deck', 'https://claude.ai/public/artifacts/admin-test-0001', '2026-12-16T08:00:00Z');

-- Not signed in: no way in.
set role anon;
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L, %L)', :CORE, :OPT), 'permission denied for function admin_learners', 'an anonymous caller cannot run admin_learners');
reset role;

set role authenticated;
-- A request with no person behind it.
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L, %L)', :CORE, :OPT), 'admin-only', 'a request without a person gets nothing');
-- A signed-in stranger to the course, and a learner who isn't an admin.
select set_config('request.jwt.claim.sub', :'C', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L, %L)', :CORE, :OPT), 'admin-only', 'a signed-in stranger gets nothing');
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L, %L)', :CORE, :OPT), 'admin-only', 'a learner who is not an admin gets nothing, not even their own row');

-- An admin.
select set_config('request.jwt.claim.sub', :'AD', false);
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(null, %L)', :OPT), 'bad_modules', 'the core list is required');
select pg_temp.expect_error(format('select * from app_ai_for_professors.admin_learners(%L, null)', :CORE), 'bad_modules', 'the optional list is required');
create temp table seen as select row_number() over () as ord, * from app_ai_for_professors.admin_learners(:CORE, :OPT);
select pg_temp.expect((select count(*) from seen) = 3, 'an admin sees the three people who used this course');
select pg_temp.expect(not exists (select 1 from seen where email in ('cy@example.edu', 'admin@example.edu')), 'and nobody who only signed in to another HintWise app');
select pg_temp.expect((select display_name = 'Ann Example' and email = 'ann@example.edu' and core_passed = 2
  and capstone_done and cert_name = 'Ann Q. Example' and first_seen = '2026-12-16T01:00:00Z' from seen where email = 'ann@example.edu'),
  'a learner''s name, email, core passes, capstone, certificate name and first visit');
select pg_temp.expect((select optional_passed = 1 from seen where email = 'ann@example.edu'), 'only Part 6 slugs count as optional passes, not a made-up one');
select pg_temp.expect((select last_seen = '2026-12-16T05:00:00Z' from seen where email = 'ann@example.edu'),
  'last seen is activity in this course, not a later sign-in to any HintWise app');
select pg_temp.expect((select display_name = 'Bo from Biology' and core_passed = 0 and not capstone_done and cert_name is null
  and first_seen = '2026-12-16T08:00:00Z' from seen where email like 'bo.%'), 'a gallery sharer with no progress, named by their gallery name');
select pg_temp.expect((select last_seen = '2026-12-16T00:30:00Z' from seen where email = 'dee@example.edu'),
  'visit times later than now from the browser are ignored; the server''s own write time stands');
select pg_temp.expect((select first_seen = '2026-12-16T00:30:00Z' from seen where email = 'dee@example.edu'),
  'a visit time before the course existed (1970) is ignored, and first seen falls back to the server''s write time (0005)');
select pg_temp.expect((select bool_and(first_seen is not null and last_seen is not null) from seen), 'nobody listed has a blank first or last seen (0005)');
select pg_temp.expect((select array_agg(email order by ord) = array['bo.example@example.edu', 'ann@example.edu', 'dee@example.edu'] from seen),
  'newest course activity first, so a future time cannot sort first');
select pg_temp.expect((select bool_and(total_learners = 3 and total_passed_one = 2 and total_passed_all = 1 and total_certificate = 0) from seen),
  'totals: 3 listed, 2 passed a core module, 1 passed all core modules, 0 met the certificate rule (all core and the capstone)');
select pg_temp.expect((select total_learners = 3 from app_ai_for_professors.admin_learners(:CORE, :OPT) limit 1),
  'the totals ride on each row, so a cut-short list still has them');
reset role;

-- It reads and never writes: the tables are unchanged by the calls above.
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 8 and (select count(*) from app_ai_for_professors.learners) = 1, 'the admin view changed nothing');
select pg_temp.expect((select p.prosecdef and p.proconfig @> array['search_path=""'] and p.provolatile = 's' from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_ai_for_professors' and p.proname = 'admin_learners'),
  'admin_learners is a stable security definer with an empty search_path');
select pg_temp.expect((select not (p.proargnames && array['user_id', 'last_sign_in']) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_ai_for_professors' and p.proname = 'admin_learners'),
  'it returns no user id and no sign-in time');
select pg_temp.expect(not has_function_privilege('anon', 'app_ai_for_professors.admin_learners(text[], text[])', 'execute') and has_function_privilege('authenticated', 'app_ai_for_professors.admin_learners(text[], text[])', 'execute'),
  'execute is granted to authenticated only');
