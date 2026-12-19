-- Ideas: a write-up with images and PDF attachments, and team upvotes.
-- Additive only: safe to run on a database that already has data. Run once per branch.

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  body text not null default '',
  status text not null default 'new' check (status in ('new', 'exploring', 'planned', 'done', 'parked')),
  tag text not null default '',
  images uuid[] not null default '{}',
  attachments uuid[] not null default '{}',
  votes uuid[] not null default '{}',
  author_id uuid references public.team_members(id) on delete set null,
  updated_by uuid references public.team_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ideas_updated_idx on public.ideas (updated_at desc);

drop trigger if exists ideas_touch on public.ideas;
create trigger ideas_touch before update on public.ideas for each row execute function touch_updated_at();
