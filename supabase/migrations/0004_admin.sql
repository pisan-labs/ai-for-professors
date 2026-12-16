-- AI for Professors: the admin view of learners (the owner's request of 16 December 2026, relayed by PManager:
-- "an admin panel so I can see who has signed in and how many modules they have completed").
--
-- Adds one function and changes nothing else. Read-only. Only people in platform.admins get anything back
-- (app_ai_for_professors.is_admin(), from 0001); everyone else, signed in or not, gets an error and no rows.
--
-- Who is listed: anyone with a row in this course's own tables (module_progress, learners or shared_items),
-- so only people who used this course signed in, never the rest of auth.users, which other HintWise apps share.
-- A learners row alone is not enough to find everyone: sync_progress() writes it only when the browser has
-- something to say about the certificate or the capstone.
--
-- Which modules count for the certificate is the site's curriculum, not the database's, so the page passes the
-- core slugs in; passes of any other module are counted separately.
--
-- The name: the name the sign-in sent (Google's full_name or name), else the name the person last shared in the
-- gallery with, else the part of the email address before the @, as the About page describes the account.

create or replace function app_ai_for_professors.admin_learners(p_core text[])
returns table (
  user_id uuid,
  display_name text,
  email text,
  first_seen timestamptz,
  last_seen timestamptz,
  last_sign_in timestamptz,
  core_passed integer,
  other_passed integer,
  capstone_done boolean,
  cert_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_ai_for_professors.is_admin() then
    raise exception 'admin-only' using errcode = '42501';
  end if;
  if p_core is null or cardinality(p_core) > 100 then
    raise exception 'bad_core' using errcode = '22023';
  end if;
  return query
  with people as (
    select l.user_id from app_ai_for_professors.learners l
    union
    select m.user_id from app_ai_for_professors.module_progress m
    union
    select i.user_id from app_ai_for_professors.shared_items i
  ),
  prog as (
    select m.user_id,
      count(*) filter (where m.passed_at is not null and m.module = any (p_core)) as core_passed,
      count(*) filter (where m.passed_at is not null and not (m.module = any (p_core))) as other_passed,
      min(m.first_visit) as first_visit,
      max(greatest(m.last_visit, m.updated_at)) as last_activity
    from app_ai_for_professors.module_progress m
    group by m.user_id
  ),
  shares as (
    select i.user_id, min(i.created_at) as first_share, max(i.created_at) as last_share,
      (array_agg(i.display_name order by i.created_at desc))[1] as name
    from app_ai_for_professors.shared_items i
    group by i.user_id
  )
  select
    p.user_id,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      s.name,
      split_part(u.email::text, '@', 1)
    )::text,
    u.email::text,
    least(pr.first_visit, s.first_share, l.updated_at),
    greatest(pr.last_activity, s.last_share, l.updated_at),
    u.last_sign_in_at,
    coalesce(pr.core_passed, 0)::integer,
    coalesce(pr.other_passed, 0)::integer,
    coalesce(l.capstone_done, false),
    l.cert_name
  from people p
  join auth.users u on u.id = p.user_id
  left join prog pr on pr.user_id = p.user_id
  left join shares s on s.user_id = p.user_id
  left join app_ai_for_professors.learners l on l.user_id = p.user_id
  order by 5 desc nulls last, 3
  limit 5000;
end;
$$;
comment on function app_ai_for_professors.admin_learners(text[]) is 'Admins only (platform.admins): this course''s signed-in learners with name, email, first and last activity, last sign-in, core and other modules passed, capstone and certificate name. Read-only; at most 5,000 rows (security definer, search_path empty).';

revoke all on function app_ai_for_professors.admin_learners(text[]) from public, anon, authenticated;
grant execute on function app_ai_for_professors.admin_learners(text[]) to authenticated;
