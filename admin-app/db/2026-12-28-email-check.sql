-- Is a website enquiry's email genuine: the automatic check, and the 6-digit code the visitor types back.
-- Additive only: safe to run on a database that already has data. Run once per branch, before the code that uses it.

alter table public.leads add column if not exists email_check text check (email_check in ('ok', 'throwaway', 'unknown'));
alter table public.leads add column if not exists email_confirmed_at timestamptz;

-- The latest code for each enquiry. Only a hash is kept, never the code itself.
create table if not exists public.lead_codes (
  lead_id uuid primary key references public.leads(id) on delete cascade,
  email text not null,
  code_hash text not null,
  sends int not null default 1,
  tries int not null default 0,
  sent_at timestamptz not null default now()
);
create index if not exists lead_codes_sent_idx on public.lead_codes (sent_at);
