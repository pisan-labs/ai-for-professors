-- Behaviour of supabase/migrations/0001_gallery.sql, run by tests/db/run.sh
-- against a scratch PostgreSQL after the migration has been applied twice.
-- Each check raises an exception when it fails; the script stops at the first.
\set ON_ERROR_STOP on
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'
\set ADMIN '00000000-0000-0000-0000-0000000000ad'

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

-- A visitor who is not signed in.
set role anon;
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery()) = 0, 'anon reads the empty gallery');
select pg_temp.expect_error($$select app_ai_for_professors.share_item('V', 'Title', '', 'https://claude.ai/public/artifacts/abcdef12-3456', 'other', true)$$, 'permission denied for function share_item', 'anon cannot share');
select pg_temp.expect_error($$select * from app_ai_for_professors.shared_items$$, 'permission denied for table shared_items', 'anon cannot read the table');
reset role;

-- A shares.
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Ann', 'Flashcards', '', 'https://claude.ai/public/artifacts/abcdef12-0001', 'flashcards', false)$$, 'consent-required', 'sharing needs consent');
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Ann', 'Bad link', '', 'https://example.com/x', 'other', true)$$, 'new row for relation "shared_items" violates check constraint "shared_items_url_check"', 'only claude.ai artifact links');
select app_ai_for_professors.share_item('Ann', 'Flashcards for cell biology', 'Flip cards', 'https://claude.ai/public/artifacts/abcdef12-0001', 'flashcards', true);
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Ann', 'Again', '', 'https://claude.ai/public/artifacts/abcdef12-0001', 'other', true)$$, 'already-shared', 'the same link twice is refused');
select app_ai_for_professors.share_item('Ann', 'Item 2', '', 'https://claude.ai/public/artifacts/abcdef12-0002', 'other', true);
select app_ai_for_professors.share_item('Ann', 'Item 3', '', 'https://claude.ai/public/artifacts/abcdef12-0003', 'other', true);
select app_ai_for_professors.share_item('Ann', 'Item 4', '', 'https://claude.ai/public/artifacts/abcdef12-0004', 'other', true);
select app_ai_for_professors.share_item('Ann', 'Item 5', '', 'https://claude.ai/public/artifacts/abcdef12-0005', 'other', true);
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Ann', 'Item 6', '', 'https://claude.ai/public/artifacts/abcdef12-0006', 'other', true)$$, 'share-limit', 'a sixth share in a day is refused');
select pg_temp.expect((select count(*) from app_ai_for_professors.shared_items) = 5, 'A reads their own five rows');
select pg_temp.expect((select bool_and(mine) from app_ai_for_professors.gallery()), 'gallery marks A''s items as theirs');

select pg_temp.expect_error($$select app_ai_for_professors.set_vote((select id from app_ai_for_professors.gallery('flashcards')), true)$$, 'own-item', 'no thumbs up for your own item');

-- B, a signed-in stranger.
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect((select count(*) from app_ai_for_professors.shared_items) = 0, 'a stranger reads none of A''s rows from the table');
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery()) = 5, 'a stranger sees all five in the gallery');
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery('flashcards')) = 1, 'filter by tag');
select pg_temp.expect(app_ai_for_professors.set_vote((select id from app_ai_for_professors.gallery('flashcards')), true) = 1, 'B gives a thumbs up');
select pg_temp.expect(app_ai_for_professors.set_vote((select id from app_ai_for_professors.gallery('flashcards')), true) = 1, 'a second thumbs up from B counts once');
select pg_temp.expect((select title from app_ai_for_professors.gallery() limit 1) = 'Flashcards for cell biology', 'most thumbs up first');
select pg_temp.expect((select voted from app_ai_for_professors.gallery('flashcards')), 'gallery marks B''s vote');
select pg_temp.expect(not app_ai_for_professors.remove_item((select id from app_ai_for_professors.gallery('flashcards'))), 'B cannot remove A''s item');
select pg_temp.expect_error($$select app_ai_for_professors.admin_items()$$, 'admin-only', 'B is not an admin');
select pg_temp.expect_error($$insert into app_ai_for_professors.votes (item_id) select id from app_ai_for_professors.gallery() limit 1$$, 'permission denied for table votes', 'no direct writes to votes');

-- Three reports from different people hide an item.
select app_ai_for_professors.report_item((select id from app_ai_for_professors.gallery() where title = 'Item 2'), 'spam');
select app_ai_for_professors.report_item((select id from app_ai_for_professors.gallery() where title = 'Item 2'), 'again');
select set_config('request.jwt.claim.sub', :'C', false);
select app_ai_for_professors.report_item((select id from app_ai_for_professors.gallery() where title = 'Item 2'), '');
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery()) = 5, 'two people reporting do not hide an item');
select set_config('request.jwt.claim.sub', :'D', false);
create temp table hidden_item as select id from app_ai_for_professors.gallery() where title = 'Item 2';
select app_ai_for_professors.report_item((select id from hidden_item), 'student names visible');
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery()) = 4, 'the third person''s report hides it');
select pg_temp.expect_error($$select app_ai_for_professors.set_vote((select id from hidden_item), true)$$, 'not-found', 'a hidden item takes no votes');

-- The admin restores and deletes.
select set_config('request.jwt.claim.sub', :'ADMIN', false);
select pg_temp.expect((select reports from app_ai_for_professors.admin_items() where title = 'Item 2') = 3, 'admin sees three reports');
select pg_temp.expect(app_ai_for_professors.admin_set_hidden((select id from hidden_item), false), 'admin restores');
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery()) = 5, 'restored item is listed again');
select pg_temp.expect((select reports from app_ai_for_professors.admin_items() where title = 'Item 2') = 0, 'restoring clears the reports');
select pg_temp.expect(app_ai_for_professors.remove_item((select id from hidden_item)), 'admin deletes');

-- A removes their own item; its votes go with it.
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect(app_ai_for_professors.remove_item((select id from app_ai_for_professors.gallery('flashcards'))), 'A removes their own item');
select pg_temp.expect((select count(*) from app_ai_for_professors.gallery()) = 3, 'three left');
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Ann', 'Again', '', 'https://claude.ai/public/artifacts/abcdef12-0099', 'other', true)$$, 'share-limit', 'removing items gives no shares back: still five today');

-- C shares; a trailing slash is the same link; a reported link removed by its owner stays blocked.
select set_config('request.jwt.claim.sub', :'C', false);
select app_ai_for_professors.share_item('Cy', 'Kinematics quiz', '', 'https://claude.ai/public/artifacts/cccccccc-0001/', 'other', true);
select pg_temp.expect((select url from app_ai_for_professors.shared_items limit 1) = 'https://claude.ai/public/artifacts/cccccccc-0001', 'the link is stored without its trailing slash');
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Cy', 'Twice', '', 'https://claude.ai/public/artifacts/cccccccc-0001', 'other', true)$$, 'already-shared', 'with or without the slash, one artifact is one item');
select pg_temp.expect_error($$select app_ai_for_professors.report_item((select id from app_ai_for_professors.gallery() where title = 'Kinematics quiz'), 'mine')$$, 'own-item', 'no one can report their own item');
select set_config('request.jwt.claim.sub', :'D', false);
select app_ai_for_professors.report_item((select id from app_ai_for_professors.gallery() where title = 'Kinematics quiz'), E'tab\there\nnew line');
select set_config('request.jwt.claim.sub', :'C', false);
select pg_temp.expect((select reason from app_ai_for_professors.reports) is null, 'C cannot read D''s report');
reset role;
select pg_temp.expect((select reason from app_ai_for_professors.reports r join app_ai_for_professors.shared_items i on i.id = r.item_id where i.title = 'Kinematics quiz') = 'tab here new line', 'control characters in a reason become spaces');
set role authenticated;
select pg_temp.expect(app_ai_for_professors.remove_item((select id from app_ai_for_professors.gallery() where title = 'Kinematics quiz')), 'C removes the reported item');
select pg_temp.expect(app_ai_for_professors.share_item('Cy', 'Back again', '', 'https://claude.ai/public/artifacts/cccccccc-0001', 'other', true) is not null, 'one report and a removal block nothing: the link can be shared again');

-- A link hidden by three reports stays blocked even after its owner deletes it; an admin restore unblocks it.
select set_config('request.jwt.claim.sub', :'D', false);
select app_ai_for_professors.share_item('Di', 'Spammy', '', 'https://claude.ai/public/artifacts/dddddddd-0001', 'other', true);
create temp table spam as select id from app_ai_for_professors.gallery() where title = 'Spammy';
select set_config('request.jwt.claim.sub', :'A', false);
select app_ai_for_professors.report_item((select id from spam), 'spam');
select set_config('request.jwt.claim.sub', :'B', false);
select app_ai_for_professors.report_item((select id from spam), 'spam');
select set_config('request.jwt.claim.sub', :'C', false);
select app_ai_for_professors.report_item((select id from spam), 'spam');
select pg_temp.expect(not exists (select 1 from app_ai_for_professors.gallery() where title = 'Spammy'), 'three reports hide it');
select set_config('request.jwt.claim.sub', :'ADMIN', false);
select pg_temp.expect(app_ai_for_professors.admin_set_hidden((select id from spam), false), 'admin restores it');
select set_config('request.jwt.claim.sub', :'D', false);
select pg_temp.expect(app_ai_for_professors.remove_item((select id from spam)), 'D removes it');
select pg_temp.expect(app_ai_for_professors.share_item('Di', 'Spammy again', '', 'https://claude.ai/public/artifacts/dddddddd-0001', 'other', true) is not null, 'after an admin restore and no new reports, the link can be shared again');
select set_config('request.jwt.claim.sub', :'ADMIN', false);
select pg_temp.expect(app_ai_for_professors.admin_set_hidden((select id from app_ai_for_professors.gallery() where title = 'Spammy again'), true), 'admin hides it');
select set_config('request.jwt.claim.sub', :'D', false);
select pg_temp.expect(app_ai_for_professors.remove_item((select id from app_ai_for_professors.shared_items where title = 'Spammy again')), 'D deletes the hidden item');
select pg_temp.expect_error($$select app_ai_for_professors.share_item('Di', 'Third time', '', 'https://claude.ai/public/artifacts/dddddddd-0001', 'other', true)$$, 'link-blocked', 'a link an admin hid cannot come back by deleting and re-sharing');
select pg_temp.expect_error($$select app_ai_for_professors.admin_unblock_link('https://claude.ai/public/artifacts/dddddddd-0001')$$, 'admin-only', 'only an admin unblocks a link');
select set_config('request.jwt.claim.sub', :'ADMIN', false);
select pg_temp.expect((select count(*) from app_ai_for_professors.admin_blocked_links()) = 1, 'admin sees the blocked link');
select pg_temp.expect(app_ai_for_professors.admin_unblock_link('https://claude.ai/public/artifacts/dddddddd-0001/'), 'admin unblocks a link whose item is gone');
select set_config('request.jwt.claim.sub', :'D', false);
select pg_temp.expect(app_ai_for_professors.share_item('Di', 'Fourth time', '', 'https://claude.ai/public/artifacts/dddddddd-0001', 'other', true) is not null, 'an unblocked link can be shared again');
reset role;
select pg_temp.expect((select count(*) from app_ai_for_professors.share_log) = 10, 'the share log kept every share (A 5, C 2, D 3)');
select pg_temp.expect((select count(*) from app_ai_for_professors.votes) = 0, 'votes went with the item');
select pg_temp.expect((select count(*) from platform.llm_apps where slug = 'ai-for-professors' and not enabled) = 1, 'the gateway row exists, switched off');

-- What check-schema checks: RLS on, no anon table access, every definer has a fixed search_path.
select pg_temp.expect(bool_and(c.relrowsecurity), 'RLS on every table') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app_ai_for_professors' and c.relkind = 'r';
select pg_temp.expect(not bool_or(has_any_column_privilege('anon', c.oid, 'SELECT') or has_any_column_privilege('anon', c.oid, 'INSERT') or has_any_column_privilege('anon', c.oid, 'UPDATE') or has_table_privilege('anon', c.oid, 'DELETE')), 'anon has no table access') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app_ai_for_professors' and c.relkind = 'r';
select pg_temp.expect(count(*) = 0, 'every security definer function fixes its search_path') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'app_ai_for_professors' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg where cfg like 'search_path=%');

-- 0002: the service role can use the schema and run the admin list's counts.
select pg_temp.expect(has_schema_privilege('service_role', 'app_ai_for_professors', 'USAGE'), 'service_role has usage on the schema (0002)');
set role service_role;
select pg_temp.expect((select count(*) from app_ai_for_professors.admin_user_counts()) >= 1, 'service_role runs admin_user_counts()');
reset role;
