-- School emails, account ids, admin flags and review notes are for the member and
-- staff only. Signed-out visitors may read just the columns public pages show, and a
-- signed-in member reads other people's profiles the same way, through the app's
-- public copy. Deploy an app version with PUBLIC_COLUMNS in public-members.ts first.
--
-- One transaction that tests itself: if public pages would lose anything, or a
-- private column is still readable, it raises an error and nothing changes.
begin;
set local lock_timeout = '5s';

create function pg_temp.public_counts() returns text language plpgsql as $$
declare me text := current_user; result text;
begin
  set local role anon;
  select concat_ws(' ', (select count(id) from public.members), (select count(*) from public.member_experiences),
    (select count(*) from public.member_leadership), (select count(*) from public.works)) into result;
  execute format('set local role %I', me);
  return result;
end;
$$;
select set_config('dw.public_before', pg_temp.public_counts(), true);

create or replace function public.can_read_private_member(target_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.members m where m.id=target_id and (
  m.auth_user_id=auth.uid()
  or public.current_staff_role()='superadmin'
  or (public.current_staff_role()='admin' and m.review_status='pending_review')
 ));
$$;
revoke all on function public.can_read_private_member(uuid) from public, anon;
grant execute on function public.can_read_private_member(uuid) to authenticated, service_role;

-- Whole rows: the member and staff.
drop policy if exists member_read_access on public.members;
drop policy if exists member_read_boundary on public.members;
drop policy if exists member_private_access on public.members;
drop policy if exists member_private_boundary on public.members;
create policy member_read_access on public.members for select to anon using(public.can_read_member(id));
create policy member_read_boundary on public.members as restrictive for select to anon using(public.can_read_member(id));
create policy member_private_access on public.members for select to authenticated using(public.can_read_private_member(id));
create policy member_private_boundary on public.members as restrictive for select to authenticated using(public.can_read_private_member(id));

-- These rules look up the signed-in member, so they never matched a signed-out
-- visitor. Left as they are, they would need the columns taken away below.
do $$
declare p record;
begin
  for p in select * from pg_policies where schemaname='public' and 'public'=any(roles)
    and concat(qual,with_check) ~ '(auth_user_id|is_admin|school_email)'
  loop
    if concat(p.qual,p.with_check) !~ 'auth\.(uid|email)\(\)' then
      raise exception 'Unexpected rule "%" on %. Nothing was changed.', p.policyname, p.tablename;
    end if;
    execute format('alter policy %I on public.%I to authenticated', p.policyname, p.tablename);
  end loop;
end;
$$;

-- Signed-out visitors: only what public pages show.
revoke select on public.members from anon;
grant select (id, created_at, member_id, first_name, last_name, slug, school, program, graduating_class, bio,
  public_email, specialties, work_schedule, profile_image_url, linkedin, portfolio, instagram, twitter, github,
  behance, dribbble, is_approved, review_status, onboarding_completed) on public.members to anon;

-- Row estimates are drawn from samples of each column, which a signed-in member could
-- probe to spell out an address. Keep almost none for the private ones.
alter table public.members alter column school_email set statistics 1,
  alter column auth_user_id set statistics 1, alter column rejection_feedback set statistics 1;
analyze public.members;

-- A view over members would ignore the rules above.
do $$
declare v text;
begin
  select string_agg(distinct c.oid::regclass::text, ', ') into v
    from pg_depend d join pg_rewrite r on r.oid=d.objid join pg_class c on c.oid=r.ev_class
    where d.classid='pg_rewrite'::regclass and d.refobjid='public.members'::regclass and c.relkind in ('v','m')
      and not coalesce(c.reloptions,'{}') && array['security_invoker=true','security_invoker=on','security_invoker=1']
      and (has_any_column_privilege('anon',c.oid,'select') or has_any_column_privilege('authenticated',c.oid,'select'));
  if v is not null then raise exception 'These views could still show private details: %. Nothing was changed.', v; end if;
end;
$$;

do $$
declare me text := current_user; person uuid; seen integer; col text;
begin
  if pg_temp.public_counts() is distinct from current_setting('dw.public_before') then
    raise exception 'Public pages would change (% to %). Nothing was changed.', current_setting('dw.public_before'), pg_temp.public_counts();
  end if;
  foreach col in array array['school_email','auth_user_id','is_admin','rejection_feedback'] loop
    if has_column_privilege('anon','public.members',col,'select') then
      raise exception '% is still public. Nothing was changed.', col;
    end if;
  end loop;
  select auth_user_id into person from public.members where auth_user_id is not null and not coalesce(is_admin,false) limit 1;
  perform set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claims','',true);
  set local role authenticated;
  select count(*) into seen from public.members;
  if seen<>0 then raise exception 'Members can still read each other. Nothing was changed.'; end if;
  if person is not null then
    perform set_config('request.jwt.claim.sub',person::text,true), set_config('request.jwt.claims',json_build_object('sub',person)::text,true);
    select count(school_email) into seen from public.members where auth_user_id=person;
    if seen<>1 then raise exception 'Members would lose their own profile. Nothing was changed.'; end if;
    perform set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claims','',true);
  end if;
  execute format('set local role %I', me);
end;
$$;
drop function pg_temp.public_counts();
notify pgrst, 'reload schema';
commit;

-- Shown in the SQL editor once everything above has worked.
select 'Done. School emails are private.' as result;
