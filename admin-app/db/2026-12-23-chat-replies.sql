-- Replies in team chat: which message a message answers. If that message is deleted, the reply stays without its quote.
-- Additive only: safe to run on a database that already has data. Run once per branch.
alter table public.chat_messages add column if not exists reply_to integer references public.chat_messages(id) on delete set null;
