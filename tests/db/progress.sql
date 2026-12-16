-- Behaviour of supabase/migrations/0003_progress.sql, run by tests/db/run.sh
-- after every migration has been applied twice. Each check raises when it fails.
\set ON_ERROR_STOP on
\set E '00000000-0000-0000-0000-00000000000e'
\set F '00000000-0000-0000-0000-00000000000f'
insert into auth.users values (:'E'), (:'F') on conflict do nothing;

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

-- Not signed in: nothing to read or write.
set role anon;
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{}')$$, 'permission denied for function sync_progress', 'anon cannot sync');
select pg_temp.expect_error($$select * from app_ai_for_professors.module_progress$$, 'permission denied for table module_progress', 'anon cannot read progress');
select pg_temp.expect_error($$select * from app_ai_for_professors.learners$$, 'permission denied for table learners', 'anon cannot read learners');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{}')$$, 'not signed in', 'a request without a person is refused');

-- E's first device.
select set_config('request.jwt.claim.sub', :'E', false);
select pg_temp.expect(app_ai_for_professors.my_progress() = '{"modules": {}, "capstoneDone": false}'::jsonb, 'nothing stored yet');
select app_ai_for_professors.sync_progress('{"modules": {}}');
select pg_temp.expect((select count(*) from app_ai_for_professors.learners) = 0, 'an empty payload writes no learner row');
select app_ai_for_professors.sync_progress($${
  "modules": {
    "what-ai-is": {"firstVisit": "2026-12-10T10:00:00Z", "lastVisit": "2026-12-10T11:00:00Z", "attempts": 2, "best": 0.6},
    "short-history": {"firstVisit": "2026-12-11T09:00:00Z", "lastVisit": "2026-12-11T09:30:00Z", "attempts": 1, "best": 1, "passedAt": "2026-12-11T09:30:00Z", "actionDone": true, "actionDoneAt": "2026-12-11T09:40:00Z"}
  },
  "certName": "Ellen Example", "certNameAt": "2026-12-11T10:00:00Z",
  "capstoneDone": true, "capstoneDoneAt": "2026-12-11T10:00:00Z",
  "notes": {"what-ai-is": "my private note"}
}$$::jsonb);
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 2, 'two modules stored');
select pg_temp.expect(position('my private note' in app_ai_for_professors.my_progress()::text) = 0, 'notes are never stored');

-- E's second device: an earlier first visit, a better score on module 1 with its first pass, a worse one on module 2.
select pg_temp.expect(
  app_ai_for_professors.sync_progress($${
    "modules": {
      "what-ai-is": {"firstVisit": "2026-12-09T08:00:00Z", "lastVisit": "2026-12-09T08:30:00Z", "attempts": 1, "best": 0.8, "passedAt": "2026-12-09T08:30:00Z"},
      "short-history": {"firstVisit": "2026-12-12T09:00:00Z", "lastVisit": "2026-12-12T10:00:00Z", "attempts": 3, "best": 0.4, "passedAt": "2026-12-12T10:00:00Z"},
      "prompting": {"firstVisit": "2026-12-12T12:00:00Z", "lastVisit": "2026-12-12T12:00:00Z"}
    }
  }$$::jsonb) is not null, 'the second device syncs');
select pg_temp.expect((select first_visit = '2026-12-09T08:00:00Z' and last_visit = '2026-12-10T11:00:00Z' from app_ai_for_professors.module_progress where module = 'what-ai-is'), 'earliest first visit and latest last visit stay');
select pg_temp.expect((select best::numeric(3,2) = 0.80 and attempts = 2 and passed_at = '2026-12-09T08:30:00Z' from app_ai_for_professors.module_progress where module = 'what-ai-is'), 'the better score wins; attempts take the larger count; the pass is kept');
select pg_temp.expect((select best = 1 and passed_at = '2026-12-11T09:30:00Z' and action_done from app_ai_for_professors.module_progress where module = 'short-history'), 'a worse score never lowers the best; the earliest pass stays; a tick without a newer change stays');
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 3, 'a module seen only on the second device is added');
select pg_temp.expect((select cert_name = 'Ellen Example' and capstone_done from app_ai_for_professors.learners), 'the certificate name and capstone stay when the payload says nothing about them');

-- Unticking sticks: the newer change wins, an older one does not.
select app_ai_for_professors.sync_progress($${"modules": {"short-history": {"actionDone": false, "actionDoneAt": "2026-12-13T09:00:00Z"}}, "capstoneDone": false, "capstoneDoneAt": "2026-12-13T09:00:00Z"}$$::jsonb);
select pg_temp.expect((select not action_done and action_done_at = '2026-12-13T09:00:00Z' from app_ai_for_professors.module_progress where module = 'short-history'), 'a newer untick wins');
select pg_temp.expect((select not capstone_done from app_ai_for_professors.learners), 'the capstone can be marked not done');
select app_ai_for_professors.sync_progress($${"modules": {"short-history": {"actionDone": true, "actionDoneAt": "2026-12-12T09:00:00Z"}}, "capstoneDone": true, "capstoneDoneAt": "2026-12-12T09:00:00Z"}$$::jsonb);
select pg_temp.expect((select not action_done from app_ai_for_professors.module_progress where module = 'short-history') and (select not capstone_done from app_ai_for_professors.learners), 'an older tick from a stale device does not undo the untick');
select app_ai_for_professors.sync_progress($${"modules": {}, "certName": "Ellen Q. Example", "certNameAt": "2026-12-14T09:00:00Z"}$$::jsonb);
select app_ai_for_professors.sync_progress($${"modules": {}, "certName": "Old Name", "certNameAt": "2026-12-01T09:00:00Z"}$$::jsonb);
select pg_temp.expect((select cert_name = 'Ellen Q. Example' from app_ai_for_professors.learners), 'the newer certificate name wins');

-- An unchanged row is not rewritten.
reset role;
update app_ai_for_professors.module_progress set updated_at = '2026-01-01T00:00:00Z' where user_id = :'E';
set role authenticated;
select app_ai_for_professors.sync_progress($${"modules": {"what-ai-is": {"best": 0.5, "attempts": 1}}}$$::jsonb);
select pg_temp.expect((select updated_at = '2026-01-01T00:00:00Z' from app_ai_for_professors.module_progress where module = 'what-ai-is'), 'a sync that changes nothing leaves the row alone');

-- Neither side has a time (ticks saved before ticks had times): a tick stays, as in the browser's merge.
select app_ai_for_professors.sync_progress($${"modules": {"prompting": {"actionDone": true}}}$$::jsonb);
select pg_temp.expect((select action_done and action_done_at is null from app_ai_for_professors.module_progress where module = 'prompting'), 'an untimed tick reaches a row that has no time either');
select app_ai_for_professors.sync_progress($${"modules": {"prompting": {"actionDone": false}}}$$::jsonb);
select pg_temp.expect((select action_done from app_ai_for_professors.module_progress where module = 'prompting'), 'and an untimed untick does not clear it');

-- Bad input is refused, and nothing half-written stays.
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('[]')$$, 'bad_progress', 'progress must be an object');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{"modules": {"Bad Slug": {}}}')$$, 'bad_progress', 'module names are slugs');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{"modules": {"what-ai-is": {"best": 2}}}')$$, 'new row for relation "module_progress" violates check constraint "module_progress_best_check"', 'a score above 1 is refused');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{"modules": {"what-ai-is": {"lastVisit": "infinity"}}}')$$, 'bad_progress', 'an infinite time is refused');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{"modules": {"what-ai-is": {"lastVisit": "now"}}}')$$, 'bad_progress', 'a word for a time (now) is refused');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{"modules": {}, "capstoneDoneAt": "epoch"}')$$, 'bad_progress', 'a word for a time (epoch) is refused');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress('{"modules": {}, "certName": "Bad\u0007Name", "certNameAt": "2026-12-15T00:00:00Z"}')$$, 'new row for relation "learners" violates check constraint "learners_cert_name_check"', 'control characters in the certificate name are refused');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress(jsonb_build_object('modules', (select jsonb_object_agg('m' || g, '{}'::jsonb) from generate_series(1, 101) g)))$$, 'bad_progress', 'at most 100 modules in one call');
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 3, 'a refused sync changes nothing');

-- At most 100 module rows per person, however many calls.
select app_ai_for_professors.sync_progress(jsonb_build_object('modules', (select jsonb_object_agg('x' || g, '{}'::jsonb) from generate_series(1, 90) g)));
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 93, '93 rows stored');
select pg_temp.expect_error($$select app_ai_for_professors.sync_progress(jsonb_build_object('modules', (select jsonb_object_agg('y' || g, '{}'::jsonb) from generate_series(1, 10) g)))$$, 'bad_progress', 'a sync that would pass 100 rows is refused');
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 93, 'and leaves the rows as they were');
reset role;
delete from app_ai_for_professors.module_progress where user_id = :'E' and module like 'x%';
set role authenticated;

-- F sees none of E's rows and cannot touch them.
select set_config('request.jwt.claim.sub', :'F', false);
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 0, 'a signed-in stranger sees no progress rows');
select pg_temp.expect((select count(*) from app_ai_for_professors.learners) = 0, 'a signed-in stranger sees no learner rows');
select pg_temp.expect(app_ai_for_professors.my_progress() = '{"modules": {}, "capstoneDone": false}'::jsonb, 'my_progress shows a stranger nothing of E''s');
select pg_temp.expect_error($$update app_ai_for_professors.module_progress set best = 0$$, 'permission denied for table module_progress', 'no direct writes');
select app_ai_for_professors.sync_progress('{"modules": {"what-ai-is": {"best": 0.2}}}');
select app_ai_for_professors.sync_progress('{"modules": {}, "certName": "Fran"}');
select app_ai_for_professors.sync_progress('{"modules": {}, "certName": "Fran B. Example"}');
select pg_temp.expect((select cert_name = 'Fran B. Example' from app_ai_for_professors.learners), 'with no time on either side, the incoming certificate name wins, as in the browser''s merge');
select app_ai_for_professors.delete_progress();
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress) = 0, 'delete_progress removes the person''s own rows');
reset role;
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress where user_id = :'E') = 3, 'and nobody else''s');

-- Deleting the account deletes the progress.
delete from auth.users where id = :'E';
select pg_temp.expect((select count(*) from app_ai_for_professors.module_progress where user_id = :'E') = 0, 'account deletion removes module progress');
select pg_temp.expect((select count(*) from app_ai_for_professors.learners where user_id = :'E') = 0, 'account deletion removes the learner row');

-- What check-schema checks, for the new tables and functions too.
select pg_temp.expect(bool_and(c.relrowsecurity), 'RLS on every table') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app_ai_for_professors' and c.relkind = 'r';
select pg_temp.expect(not bool_or(has_any_column_privilege('anon', c.oid, 'SELECT') or has_any_column_privilege('anon', c.oid, 'INSERT') or has_any_column_privilege('anon', c.oid, 'UPDATE') or has_table_privilege('anon', c.oid, 'DELETE')), 'anon has no table access') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app_ai_for_professors' and c.relkind = 'r';
select pg_temp.expect(count(*) = 0, 'every security definer function fixes its search_path') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'app_ai_for_professors' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg where cfg like 'search_path=%');
