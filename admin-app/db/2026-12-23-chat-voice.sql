-- Voice notes in team chat: the recording (kept with the other uploaded files) and its length in seconds.
-- Additive only: safe to run on a database that already has data. Run once per branch.
alter table public.chat_messages add column if not exists voice uuid references public.files(id) on delete set null;
alter table public.chat_messages add column if not exists voice_secs integer;
