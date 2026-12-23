-- Voice notes on tasks: a list of { id (the recording in public.files), secs, by (who recorded it) }.
-- Additive only: safe to run on a database that already has data. Run once per branch.
alter table public.tasks add column if not exists voice jsonb not null default '[]';
