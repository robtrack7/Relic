alter table public.session_reviews add column recap text not null default '' check (length(recap) <= 4000);
