-- Scenes the Librarian drew were kept as the GM's own whenever a whole story was laid or reshaped.
-- Its receipts say which ones it wrote first, or filled in while they said nothing, so they can be marked again.
-- The mark says who drafted a scene, not who may change it.
-- Only the mark changes, so this is not a new revision of any scene.
alter table public.story_items disable trigger user;
update public.story_items i set metadata = i.metadata || '{"drafted": true}'::jsonb
where i.kind <> 'arc' and not i.metadata ? 'drafted' and (i.metadata->>'author' = 'librarian' or exists (
  select 1 from public.librarian_steps s join public.librarian_tasks t on t.id = s.task_id
  where t.world_id = i.world_id and s.status = 'saved' and s.changes #> array['effect','shaped','revisions',i.id::text] is not null
    and case when exists (select 1 from jsonb_array_elements(coalesce(s.changes #> '{effect,shaped,before,story,scenes}', '[]'::jsonb)) b where b->>'id' = i.id::text)
      then i.summary <> '' and exists (select 1 from jsonb_array_elements(s.changes #> '{effect,shaped,before,story,scenes}') b where b->>'id' = i.id::text and coalesce(b->>'text','') = '')
      else s.changes #>> array['effect','shaped','revisions',i.id::text] = '0' end));
alter table public.story_items enable trigger user;
