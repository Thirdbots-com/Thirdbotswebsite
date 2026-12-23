-- Team chat: one shared room, work updates, and how far each person has read.
-- Additive only: safe to run on a database that already has data. Run once per branch.

create table if not exists public.chat_messages (
  id integer generated always as identity primary key,
  member_id uuid references public.team_members(id) on delete set null,
  kind text not null default 'message' check (kind in ('message', 'update')),
  body text not null default '',
  images uuid[] not null default '{}',
  task_number integer,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_updates_idx on public.chat_messages (id desc) where kind = 'update';

create table if not exists public.chat_reads (
  member_id uuid primary key references public.team_members(id) on delete cascade,
  last_id integer not null default 0
);
