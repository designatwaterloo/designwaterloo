-- A reviewer's note on a piece of work, and when it was submitted or turned down,
-- stay on the row after approval, where anyone could read them. Leave only what a
-- public page would show. New columns stay private until they are added here.
--
-- No app version reads this table yet, so this can run before or after any deploy,
-- and running it twice is safe. Which rows can be read does not change. To show
-- owners and reviewers the note later, read it on the server after checking who asks.
begin;
set local lock_timeout = '5s';
revoke select on public.works from public, anon, authenticated;
grant select (id, member_id, slug, title, description, year, external_url, cover_image_url, images,
  cover_aspect_ratio, review_status, approved_at, published_at, created_at) on public.works to anon, authenticated;

do $$
declare who text; col text;
begin
  foreach who in array array['anon','authenticated'] loop
    foreach col in array array['rejection_feedback','submitted_at','rejected_at','updated_at'] loop
      if has_column_privilege(who,'public.works',col,'select') then
        raise exception '% can still read works.%. Nothing was changed.', who, col;
      end if;
    end loop;
  end loop;
end;
$$;
notify pgrst, 'reload schema';
commit;
