-- The five card papers of one world, so a campaign looks the same on every device. Presentation only, never truth.
alter table public.worlds add column colours jsonb
  check (colours is null or (jsonb_typeof(colours) = 'object' and length(colours::text) < 400));
