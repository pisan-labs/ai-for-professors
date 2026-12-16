-- AI for Professors: progress across devices. Schema app_ai_for_professors.
--
-- NOT APPLIED. Copied byte for byte into claude-built-apps
-- `ai-for-professors/supabase/migrations/` and applied by the Plabs session at
-- the owner's approval gate (the owner's yes, 16 December 2026, "1-3 yes",
-- item 2), then checked with `check-schema`. Written to be applied twice;
-- once applied it never changes, and a fix goes in 0004_<name>.sql.
--
-- Shape (PLAN.md section 6, question 3's default):
-- - For a signed-in learner, the progress kept in the browser also goes to the
--   shared database, and the two merge at sign-in: the best score wins, the
--   earliest pass stays, the earliest first visit and the latest last visit
--   stay, attempts take the larger count, and a box ticked on either side
--   stays ticked. sync_progress() does the merge in one call and returns the
--   merged record, which the browser saves.
-- - What is stored: per module, first and last visit, attempts, best score,
--   when it was passed, and the "do this in your course" tick; per learner,
--   the last module opened, the name for the certificate, and whether the
--   capstone is done. The "In your course" notes and the capstone text are
--   NOT stored here: they never leave the browser (CLAUDE.md, privacy).
-- - A person reads only their own rows (RLS); nobody else can, signed in or
--   not. Writes go only through sync_progress() and delete_progress().
-- - Deleting the account deletes the rows (on delete cascade), and
--   delete_progress() deletes them on request.

create table if not exists app_ai_for_professors.module_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  module text not null check (module ~ '^[a-z0-9-]{1,60}$'),
  first_visit timestamptz,
  last_visit timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 10000),
  best real not null default 0 check (best between 0 and 1),
  passed_at timestamptz,
  action_done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, module)
);
comment on table app_ai_for_professors.module_progress is 'One row per learner and module: visits, attempts, best score (0..1), first pass, the course-action tick. Own rows only; written by sync_progress().';

create table if not exists app_ai_for_professors.learners (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  last_module text check (last_module ~ '^[a-z0-9-]{1,60}$'),
  cert_name text check (char_length(cert_name) <= 80 and cert_name !~ '[[:cntrl:]]'),
  capstone_done boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table app_ai_for_professors.learners is 'One row per learner: last module opened, the name for the certificate, capstone done (a flag; the capstone text stays in the browser). Own row only; written by sync_progress().';

alter table app_ai_for_professors.module_progress enable row level security;
alter table app_ai_for_professors.learners enable row level security;

drop policy if exists module_progress_select_own on app_ai_for_professors.module_progress;
create policy module_progress_select_own on app_ai_for_professors.module_progress for select to authenticated using (user_id = auth.uid());
drop policy if exists learners_select_own on app_ai_for_professors.learners;
create policy learners_select_own on app_ai_for_professors.learners for select to authenticated using (user_id = auth.uid());

revoke all on app_ai_for_professors.module_progress, app_ai_for_professors.learners from public, anon, authenticated;
grant select on app_ai_for_professors.module_progress, app_ai_for_professors.learners to authenticated;

-- The person's record as the browser keeps it (src/scripts/progress.ts, Progress
-- without notes): {modules: {slug: {...}}, last, certName, capstoneDone}.
create or replace function app_ai_for_professors.my_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'modules', coalesce((
      select jsonb_object_agg(m.module, jsonb_strip_nulls(jsonb_build_object(
        'firstVisit', m.first_visit,
        'lastVisit', m.last_visit,
        'attempts', m.attempts,
        'best', m.best,
        'passedAt', m.passed_at,
        'actionDone', m.action_done)))
      from app_ai_for_professors.module_progress m where m.user_id = auth.uid()), '{}'::jsonb),
    'last', l.last_module,
    'certName', l.cert_name,
    'capstoneDone', coalesce(l.capstone_done, false)))
  from (select 1) one
  left join app_ai_for_professors.learners l on l.user_id = auth.uid()
$$;

create or replace function app_ai_for_professors.sync_progress(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  k text;
  v jsonb;
  n integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 200000 then
    raise exception 'bad_progress' using errcode = '22023';
  end if;
  if p ? 'modules' and jsonb_typeof(p->'modules') <> 'object' then
    raise exception 'bad_progress' using errcode = '22023';
  end if;
  select count(*) into n from jsonb_object_keys(coalesce(p->'modules', '{}'::jsonb));
  if n > 100 then
    raise exception 'bad_progress' using errcode = '22023';
  end if;

  for k, v in select key, value from jsonb_each(coalesce(p->'modules', '{}'::jsonb)) loop
    if k !~ '^[a-z0-9-]{1,60}$' or jsonb_typeof(v) <> 'object' then
      raise exception 'bad_progress' using errcode = '22023';
    end if;
    insert into app_ai_for_professors.module_progress as m
      (user_id, module, first_visit, last_visit, attempts, best, passed_at, action_done)
    values (
      uid, k,
      (v->>'firstVisit')::timestamptz,
      (v->>'lastVisit')::timestamptz,
      coalesce((v->>'attempts')::integer, 0),
      coalesce((v->>'best')::real, 0),
      (v->>'passedAt')::timestamptz,
      coalesce((v->>'actionDone')::boolean, false))
    on conflict (user_id, module) do update set
      first_visit = least(m.first_visit, excluded.first_visit),
      last_visit = greatest(m.last_visit, excluded.last_visit),
      attempts = greatest(m.attempts, excluded.attempts),
      best = greatest(m.best, excluded.best),
      passed_at = least(m.passed_at, excluded.passed_at),
      action_done = m.action_done or excluded.action_done,
      updated_at = now();
  end loop;

  insert into app_ai_for_professors.learners as l (user_id, last_module, cert_name, capstone_done)
  values (
    uid,
    nullif(p->>'last', ''),
    nullif(btrim(coalesce(p->>'certName', '')), ''),
    coalesce((p->>'capstoneDone')::boolean, false))
  on conflict (user_id) do update set
    last_module = coalesce(excluded.last_module, l.last_module),
    cert_name = coalesce(excluded.cert_name, l.cert_name),
    capstone_done = l.capstone_done or excluded.capstone_done,
    updated_at = now();

  return app_ai_for_professors.my_progress();
end;
$$;
comment on function app_ai_for_professors.sync_progress(jsonb) is 'Merges the browser''s progress into the signed-in person''s rows (best score, earliest pass, earliest first visit, latest last visit, larger attempts, ticks stay ticked) and returns the merged record (security definer, search_path empty).';

create or replace function app_ai_for_professors.delete_progress() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  delete from app_ai_for_professors.module_progress where user_id = auth.uid();
  delete from app_ai_for_professors.learners where user_id = auth.uid();
end;
$$;
comment on function app_ai_for_professors.delete_progress() is 'Deletes the signed-in person''s stored progress (security definer, search_path empty).';

revoke all on function app_ai_for_professors.my_progress(), app_ai_for_professors.sync_progress(jsonb), app_ai_for_professors.delete_progress() from public, anon, authenticated;
grant execute on function app_ai_for_professors.my_progress(), app_ai_for_professors.sync_progress(jsonb), app_ai_for_professors.delete_progress() to authenticated;
