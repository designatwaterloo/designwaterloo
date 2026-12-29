-- Makes every works column readable again, as before.
begin;
grant select on public.works to anon, authenticated;
notify pgrst, 'reload schema';
commit;
