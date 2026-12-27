-- Sales leads: businesses the team adds by hand (source 'manual') or from an Excel file (source 'import'), next to the website's leads.
-- Safe to run on a database that already has data: adds columns, and lets a lead have no email. Run once per branch, before the code that uses it.

alter table public.leads add column if not exists phone text;
alter table public.leads add column if not exists business_type text;
alter table public.leads add column if not exists city text;
alter table public.leads add column if not exists created_by uuid references public.team_members(id) on delete set null;
alter table public.leads alter column email drop not null;
create index if not exists leads_source_idx on public.leads (source, created_at desc);
