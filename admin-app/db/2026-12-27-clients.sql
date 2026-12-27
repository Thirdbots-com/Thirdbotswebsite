-- Call history on leads, clients (leads whose deal is done), and the morning summary.
-- Additive only: safe to run on a database that already has data. Run once per branch, before the code that uses it.

alter table public.leads add column if not exists next_call date;
alter table public.leads add column if not exists deal_value numeric(14, 2);
alter table public.leads add column if not exists files uuid[] not null default '{}';

-- Every call, message or meeting with a lead: who, when, what was said.
create table if not exists public.lead_calls (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  member_id uuid references public.team_members(id) on delete set null,
  how text not null check (how in ('call', 'whatsapp', 'meeting', 'email')),
  result text not null check (result in ('spoke', 'yes', 'none', 'no')),
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists lead_calls_lead_idx on public.lead_calls (lead_id, created_at desc);

-- The client a project is for. (projects.lead_id is something else: the team member who leads it.)
alter table public.projects add column if not exists client_id uuid references public.leads(id) on delete set null;
create index if not exists projects_client_idx on public.projects (client_id);

-- The morning summary: each device's choice, and the days it has gone out, so it is never sent twice.
alter table public.push_subscriptions add column if not exists morning boolean not null default true;
create table if not exists public.morning_sent (
  day date primary key,
  sent_at timestamptz not null default now()
);
