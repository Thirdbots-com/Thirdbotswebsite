-- What each device is told about: tasks, team chat, or both. Devices already registered keep getting both.
-- Additive only: safe to run on a database that already has data. Run once per branch.
alter table public.push_subscriptions add column if not exists tasks boolean not null default true;
alter table public.push_subscriptions add column if not exists chat boolean not null default true;
