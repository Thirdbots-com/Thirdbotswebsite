-- Daily docs: folders, written docs and uploaded files the team keeps day by day.
-- Additive only: safe to run on a database that already has data. Run once per branch, before the code that uses it.

create table if not exists public.daily_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('folder', 'note', 'file')),
  parent_id uuid references public.daily_items(id) on delete cascade,
  name text not null,
  body text not null default '',
  day date not null,
  file_id uuid references public.files(id) on delete set null,
  attachments uuid[] not null default '{}',
  author_id uuid references public.team_members(id) on delete set null,
  updated_by uuid references public.team_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists daily_items_parent_idx on public.daily_items (parent_id);
create index if not exists daily_items_day_idx on public.daily_items (day desc);

drop trigger if exists daily_items_touch on public.daily_items;
create trigger daily_items_touch before update on public.daily_items for each row execute function touch_updated_at();
