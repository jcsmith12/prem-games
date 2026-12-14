-- Personal push notifications (web push to phones and desktops).
-- Devices, each player's switches per kind, and a send log whose primary key
-- stops anything going to the same player twice.

create table public.push_subscriptions (
  id               bigint generated always as identity primary key,
  player_id        uuid not null references public.players (id) on delete cascade,
  endpoint         text not null unique,
  p256dh           text not null,
  auth             text not null,
  user_agent       text,
  created_at       timestamptz not null default now(),
  last_success_at  timestamptz
);
create index push_subscriptions_player on public.push_subscriptions (player_id);

-- No row = the default for that kind (see lib/push/kinds.ts).
create table public.push_preferences (
  player_id  uuid not null references public.players (id) on delete cascade,
  kind       text not null check (kind in ('reminders', 'chooser', 'results', 'goals', 'news')),
  enabled    boolean not null,
  primary key (player_id, kind)
);

create table public.push_sent (
  player_id   uuid not null references public.players (id) on delete cascade,
  key         text not null,
  kind        text not null,
  title       text not null,
  devices     int not null default 0,
  delivered   int not null default 0,
  created_at  timestamptz not null default now(),
  primary key (player_id, key)
);
create index push_sent_recent on public.push_sent (created_at desc);

-- Players see only their own rows. Writes go through server actions (which
-- check who is asking) and the cron job, both with the service role.
alter table public.push_subscriptions enable row level security;
alter table public.push_preferences   enable row level security;
alter table public.push_sent          enable row level security;
create policy own_read on public.push_subscriptions for select to authenticated
  using (player_id = public.current_player_id());
create policy own_read on public.push_preferences for select to authenticated
  using (player_id = public.current_player_id());
create policy own_read on public.push_sent for select to authenticated
  using (player_id = public.current_player_id() or public.is_admin());
