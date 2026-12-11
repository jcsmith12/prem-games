-- Teams notifications (BUILD_GUIDE §7): per-type switches and a send log that
-- also stops anything being posted twice (unique key per message).

create table public.notification_settings (
  kind     text primary key check (kind in ('open', 'chooser', 'chosen', 'lock', 'reveal', 'results')),
  enabled  boolean not null default true
);

create table public.notifications_sent (
  id          bigint generated always as identity primary key,
  key         text not null unique,
  kind        text not null,
  title       text not null,
  status      text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  attempts    int not null default 0,
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index notifications_sent_recent on public.notifications_sent (created_at desc);

alter table public.notification_settings enable row level security;
alter table public.notifications_sent    enable row level security;
create policy admin_read on public.notification_settings for select to authenticated using (public.is_admin());
create policy admin_read on public.notifications_sent    for select to authenticated using (public.is_admin());
