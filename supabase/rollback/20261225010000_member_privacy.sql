-- Makes every member column public again, as before. Prefer fixing forward.
begin;
grant select on public.members to anon;
drop policy if exists member_private_access on public.members;
drop policy if exists member_private_boundary on public.members;
alter policy member_read_access on public.members to anon, authenticated;
alter policy member_read_boundary on public.members to anon, authenticated;
drop function if exists public.can_read_private_member(uuid);
alter table public.members alter column school_email set statistics -1,
  alter column auth_user_id set statistics -1, alter column rejection_feedback set statistics -1;
notify pgrst, 'reload schema';
commit;
