-- Tasks linked to a chat message, shown as cards under it.
-- Additive only: safe to run on a database that already has data. Run once per branch.
alter table public.chat_messages add column if not exists tasks integer[] not null default '{}';
