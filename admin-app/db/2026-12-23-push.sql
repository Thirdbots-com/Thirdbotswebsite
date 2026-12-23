-- Phone and computer notifications (Web Push).
-- Additive only: safe to run on a database that already has data. Run once per branch.

-- One row per browser or phone where a team member turned notifications on.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  member_id uuid not null references public.team_members(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_member_idx on public.push_subscriptions (member_id);

-- The server's own key pair for signing notifications. Made by the server the first time it is needed.
-- Kept out of public.settings, because settings are published to the website.
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
