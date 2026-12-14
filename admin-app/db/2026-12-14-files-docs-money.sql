-- Uploaded files (doc PDFs and money receipts), doc formats, and the Money section.
-- Additive only: safe to run on a database that already has data. Run once per branch.

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mime text not null,
  size int not null check (size > 0 and size <= 4194304),
  data bytea not null,
  created_by uuid references public.team_members(id),
  created_at timestamptz not null default now()
);

alter table public.docs add column if not exists format text not null default 'md';
alter table public.docs add column if not exists file_id uuid references public.files(id) on delete set null;
alter table public.docs add column if not exists file_name text;
alter table public.docs add column if not exists file_size int;
do $$ begin
  alter table public.docs add constraint docs_format_check check (format in ('md', 'txt', 'pdf'));
exception when duplicate_object then null; end $$;

create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('expense', 'income')),
  amount numeric(12, 2) not null check (amount > 0),
  day date not null,
  category text not null,
  description text not null default '',
  person_id uuid references public.team_members(id),
  method text not null default '',
  project_id uuid references public.projects(id) on delete set null,
  receipt_id uuid references public.files(id) on delete set null,
  created_by uuid references public.team_members(id),
  updated_by uuid references public.team_members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists money_entries_day_idx on public.money_entries (day desc);

drop trigger if exists money_entries_touch on public.money_entries;
create trigger money_entries_touch before update on public.money_entries for each row execute function touch_updated_at();
