-- My probes of the SQL Claude wrote in supabase-results.json (turn 2), run on 16 December 2026 against PostgreSQL 16.15 with
-- roles named anon and authenticated, pgcrypto in a schema named extensions, and usage on public granted to both roles,
-- as in a Supabase project. Not a Supabase project: its default privileges can differ. Claude's SQL was applied unchanged
-- except for the passphrase. The output follows at the end.

-- Probes of the SQL Claude wrote for module 23, as the anon role (what the publishable key uses).
\set ON_ERROR_STOP off
set role anon;
\echo '1. insert a valid answer'
insert into public.answers (question_id, is_correct) values ('q3', true);
insert into public.answers (question_id, is_correct) values ('q3', false);
insert into public.answers (question_id, is_correct) values ('q7', false);
\echo '2. read the table back (should fail)'
select * from public.answers;
\echo '3. insert and ask for the row back (should fail)'
insert into public.answers (question_id, is_correct) values ('q1', true) returning *;
\echo '4. supply a precise timestamp (should fail)'
insert into public.answers (question_id, is_correct, answered_at) values ('q1', true, now());
\echo '5. an id outside q1..q10 (should fail)'
insert into public.answers (question_id, is_correct) values ('q11', true);
\echo '6. change or remove rows (should fail)'
update public.answers set is_correct = true;
delete from public.answers;
\echo '7. read the passphrase hash (should fail)'
select * from private.admin_secret;
\echo '8. stats with a wrong passphrase (should fail after a pause)'
select * from public.question_stats('guess');
\echo '9. stats with the right passphrase'
select * from public.question_stats('correct horse battery staple, twenty plus');
reset role;
\echo '10. what is stored'
select question_id, is_correct, answered_at, answered_at = date_trunc('hour', answered_at) as on_the_hour from public.answers;

/* Output:
SET
1. insert a valid answer
INSERT 0 1
INSERT 0 1
INSERT 0 1
2. read the table back (should fail)
probe:9: ERROR:  permission denied for table answers
3. insert and ask for the row back (should fail)
probe:11: ERROR:  permission denied for table answers
4. supply a precise timestamp (should fail)
probe:13: ERROR:  permission denied for table answers
5. an id outside q1..q10 (should fail)
probe:15: ERROR:  new row for relation "answers" violates check constraint "answers_question_id_check"
6. change or remove rows (should fail)
probe:17: ERROR:  permission denied for table answers
probe:18: ERROR:  permission denied for table answers
7. read the passphrase hash (should fail)
probe:20: ERROR:  permission denied for schema private
LINE 1: select * from private.admin_secret;
                      ^
8. stats with a wrong passphrase (should fail after a pause)
probe:22: ERROR:  forbidden
CONTEXT:  PL/pgSQL function public.question_stats(text) line 8 at RAISE
9. stats with the right passphrase
 question_id | attempts | correct | pct_correct 
-------------+----------+---------+-------------
 q7          |        1 |       0 |         0.0
 q3          |        2 |       1 |        50.0
(2 rows)

RESET
10. what is stored
 question_id | is_correct |      answered_at       | on_the_hour 
-------------+------------+------------------------+-------------
 q3          | t          | 2026-12-16 17:00:00+00 | t
 q3          | f          | 2026-12-16 17:00:00+00 | t
 q7          | f          | 2026-12-16 17:00:00+00 | t
(3 rows)

*/
