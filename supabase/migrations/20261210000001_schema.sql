-- Prem Games schema, RLS, lock triggers and derived views.
-- Source of truth: docs/BUILD_GUIDE.md §4. All times are timestamptz (UTC).

-- ───────────────────────────── Core tables ─────────────────────────────

create table public.players (
  id            uuid primary key default gen_random_uuid(),
  display_name  text not null unique,
  email         text not null unique check (email = lower(email)),
  auth_user_id  uuid unique references auth.users (id) on delete set null,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now()
);
-- Exactly one admin (the league owner) for now (Q9).
create unique index players_single_admin on public.players (is_admin) where is_admin;

create table public.seasons (
  id              bigint generated always as identity primary key,
  label           text not null unique,
  api_season_year int not null,
  is_current      boolean not null default false
);
create unique index seasons_single_current on public.seasons (is_current) where is_current;

create table public.clubs (
  id           bigint generated always as identity primary key,
  code         text not null unique check (code ~ '^[A-Z]{3}$'),
  name         text not null,
  short_name   text not null,
  color        text not null,
  api_team_id  int unique
);

create table public.matchweeks (
  id             bigint generated always as identity primary key,
  season_id      bigint not null references public.seasons (id),
  number         int not null check (number between 1 and 38),
  first_kickoff  timestamptz,
  status         text not null default 'upcoming'
                 check (status in ('upcoming', 'open', 'locked', 'complete')),
  unique (season_id, number)
);

create table public.fixtures (
  id                 bigint generated always as identity primary key,
  matchweek_id       bigint not null references public.matchweeks (id),
  api_match_id       int unique,
  home_club_id       bigint not null references public.clubs (id),
  away_club_id       bigint not null references public.clubs (id),
  kickoff            timestamptz not null,
  status             text not null default 'SCHEDULED',
  home_goals         int check (home_goals >= 0),
  away_goals         int check (away_goals >= 0),
  result_overridden  boolean not null default false,
  updated_at         timestamptz not null default now(),
  check (home_club_id <> away_club_id)
);
create index fixtures_matchweek on public.fixtures (matchweek_id);

-- ───────────────────────────── Survivor ─────────────────────────────

create table public.survivor_entries (
  id         bigint generated always as identity primary key,
  season_id  bigint not null references public.seasons (id),
  player_id  uuid not null references public.players (id),
  unique (season_id, player_id)
);

create table public.survivor_picks (
  id            bigint generated always as identity primary key,
  entry_id      bigint not null references public.survivor_entries (id) on delete cascade,
  matchweek_id  bigint not null references public.matchweeks (id),
  club_id       bigint not null references public.clubs (id),
  fixture_id    bigint not null references public.fixtures (id),
  locked_at     timestamptz,
  outcome       text check (outcome in ('win', 'draw', 'loss', 'void')),
  entered_by    uuid references public.players (id),
  unique (entry_id, matchweek_id)
);

-- ───────────────────────────── Points are Bad ─────────────────────────────

create table public.pab_entries (
  id              bigint generated always as identity primary key,
  season_id       bigint not null references public.seasons (id),
  player_id       uuid not null references public.players (id),
  rotation_order  int not null,
  unique (season_id, player_id),
  unique (season_id, rotation_order)
);

create table public.pab_weeks (
  id                bigint generated always as identity primary key,
  season_id         bigint not null references public.seasons (id),
  week_number       int not null check (week_number >= 1),
  matchweek_id      bigint references public.matchweeks (id),
  chooser_entry_id  bigint not null references public.pab_entries (id),
  fixture_id        bigint references public.fixtures (id),
  status            text not null default 'awaiting_choice'
                    check (status in ('awaiting_choice', 'open', 'locked', 'scored', 'void')),
  unique (season_id, week_number)
);

create table public.pab_predictions (
  id            bigint generated always as identity primary key,
  week_id       bigint not null references public.pab_weeks (id) on delete cascade,
  entry_id      bigint not null references public.pab_entries (id) on delete cascade,
  home_goals    int not null check (home_goals between 0 and 20),
  away_goals    int not null check (away_goals between 0 and 20),
  submitted_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  entered_by    uuid references public.players (id),
  unique (week_id, entry_id)
);

-- ───────────────────────────── Audit ─────────────────────────────

create table public.audit_log (
  id               bigint generated always as identity primary key,
  actor_player_id  uuid references public.players (id),
  action           text not null,
  target           text not null,
  before           jsonb,
  after            jsonb,
  at               timestamptz not null default now()
);

-- ───────────────────────────── Helper functions ─────────────────────────────
-- security definer so policies can look up the caller without recursing into RLS.

create function public.current_player_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.players where auth_user_id = auth.uid()
$$;

create function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.players where auth_user_id = auth.uid())
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.players where auth_user_id = auth.uid()), false)
$$;

-- Survivor locks at the first kickoff of the matchweek (Q4 default).
create function public.survivor_lock_at(p_matchweek_id bigint) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(m.first_kickoff, (select min(kickoff) from public.fixtures where matchweek_id = m.id))
  from public.matchweeks m where m.id = p_matchweek_id
$$;

-- PaB predictions lock at the chosen fixture's kickoff.
create function public.pab_lock_at(p_week_id bigint) returns timestamptz
language sql stable security definer set search_path = public as $$
  select f.kickoff from public.pab_weeks w join public.fixtures f on f.id = w.fixture_id
  where w.id = p_week_id
$$;

-- True when the statement comes from an end user through the API (not the
-- service role used by server-side admin actions and cron jobs).
create function public.is_end_user() returns boolean
language sql stable as $$
  select current_user in ('authenticated', 'anon')
$$;

create function public.my_survivor_entry_ids() returns setof bigint
language sql stable security definer set search_path = public as $$
  select id from public.survivor_entries where player_id = public.current_player_id()
$$;

create function public.my_pab_entry_ids() returns setof bigint
language sql stable security definer set search_path = public as $$
  select id from public.pab_entries where player_id = public.current_player_id()
$$;

-- ───────────────────────────── Lock triggers ─────────────────────────────
-- Locks are enforced here, not only in the UI. Admin actions run as the
-- service role and bypass these checks (and write audit_log themselves).

-- Not security definer: it must see the caller's role, and its reads run under the caller's RLS.
create function public.survivor_pick_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_fixture public.fixtures;
begin
  if not public.is_end_user() then
    return coalesce(new, old);
  end if;

  if tg_op in ('UPDATE', 'DELETE')
     and now() >= public.survivor_lock_at(old.matchweek_id) then
    raise exception 'Survivor pick is locked' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  if now() >= public.survivor_lock_at(new.matchweek_id) then
    raise exception 'Survivor pick is locked' using errcode = 'P0001';
  end if;

  select * into v_fixture from public.fixtures where id = new.fixture_id;
  if v_fixture.matchweek_id <> new.matchweek_id
     or new.club_id not in (v_fixture.home_club_id, v_fixture.away_club_id) then
    raise exception 'Club does not play in that fixture this matchweek' using errcode = 'P0001';
  end if;

  -- Q1: a club that has already won for you is ticked off for good.
  if exists (
    select 1 from public.survivor_picks p
    where p.entry_id = new.entry_id and p.club_id = new.club_id and p.outcome = 'win'
      and p.id is distinct from new.id
  ) then
    raise exception 'That club is already ticked off' using errcode = 'P0001';
  end if;

  -- End users can never set outcomes or who entered the pick.
  new.outcome := null;
  new.entered_by := null;
  new.locked_at := null;
  return new;
end $$;

create trigger survivor_pick_guard
before insert or update or delete on public.survivor_picks
for each row execute function public.survivor_pick_guard();

-- Not security definer: it must see the caller's role, and its reads run under the caller's RLS.
create function public.pab_prediction_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_status text;
  v_lock timestamptz;
begin
  if not public.is_end_user() then
    if tg_op = 'UPDATE' then new.updated_at := now(); end if;
    return coalesce(new, old);
  end if;

  select status into v_status from public.pab_weeks
  where id = coalesce(new.week_id, old.week_id);
  v_lock := public.pab_lock_at(coalesce(new.week_id, old.week_id));

  if v_status <> 'open' or v_lock is null or now() >= v_lock then
    raise exception 'Predictions are locked for this week' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.week_id <> old.week_id or new.entry_id <> old.entry_id) then
    raise exception 'Cannot move a prediction' using errcode = 'P0001';
  end if;

  new.entered_by := null;
  new.updated_at := now();
  if tg_op = 'INSERT' then new.submitted_at := now(); end if;
  return new;
end $$;

create trigger pab_prediction_guard
before insert or update or delete on public.pab_predictions
for each row execute function public.pab_prediction_guard();

-- ───────────────────────────── RPCs ─────────────────────────────

-- Join the league: link the signed-in auth user to the pre-created player row
-- with the same email. The players table is the allow-list.
create function public.claim_player() returns public.players
language plpgsql security definer set search_path = public as $$
declare
  v_player public.players;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select * into v_player from public.players where auth_user_id = auth.uid();
  if found then
    return v_player;
  end if;
  update public.players set auth_user_id = auth.uid()
  where email = lower(auth.email()) and auth_user_id is null
  returning * into v_player;
  if not found then
    raise exception 'This email is not on the league list' using errcode = '42501';
  end if;
  return v_player;
end $$;

-- The chooser picks the week's fixture.
create function public.choose_pab_fixture(p_week_id bigint, p_fixture_id bigint)
returns public.pab_weeks
language plpgsql security definer set search_path = public as $$
declare
  v_week public.pab_weeks;
  v_fixture public.fixtures;
begin
  select * into v_week from public.pab_weeks where id = p_week_id for update;
  if not found then
    raise exception 'No such week' using errcode = 'P0002';
  end if;
  if v_week.chooser_entry_id not in (select public.my_pab_entry_ids()) then
    raise exception 'It is not your pick this week' using errcode = '42501';
  end if;
  if v_week.status <> 'awaiting_choice' then
    raise exception 'The fixture has already been chosen' using errcode = 'P0001';
  end if;
  select * into v_fixture from public.fixtures where id = p_fixture_id;
  if not found or v_fixture.matchweek_id is distinct from v_week.matchweek_id then
    raise exception 'That fixture is not in this matchweek' using errcode = 'P0001';
  end if;
  if now() >= v_fixture.kickoff then
    raise exception 'That fixture has already kicked off' using errcode = 'P0001';
  end if;
  update public.pab_weeks set fixture_id = p_fixture_id, status = 'open'
  where id = p_week_id returning * into v_week;
  return v_week;
end $$;

-- ───────────────────────────── Row Level Security ─────────────────────────────

alter table public.players          enable row level security;
alter table public.seasons          enable row level security;
alter table public.clubs            enable row level security;
alter table public.matchweeks       enable row level security;
alter table public.fixtures         enable row level security;
alter table public.survivor_entries enable row level security;
alter table public.survivor_picks   enable row level security;
alter table public.pab_entries      enable row level security;
alter table public.pab_weeks        enable row level security;
alter table public.pab_predictions  enable row level security;
alter table public.audit_log        enable row level security;

-- Members read shared league data.
create policy members_read on public.players          for select to authenticated using (public.is_member());
create policy members_read on public.seasons          for select to authenticated using (public.is_member());
create policy members_read on public.clubs            for select to authenticated using (public.is_member());
create policy members_read on public.matchweeks       for select to authenticated using (public.is_member());
create policy members_read on public.fixtures         for select to authenticated using (public.is_member());
create policy members_read on public.survivor_entries for select to authenticated using (public.is_member());
create policy members_read on public.pab_entries      for select to authenticated using (public.is_member());
create policy members_read on public.pab_weeks        for select to authenticated using (public.is_member());

-- Emails are private: members can't read the email column (column grant).
revoke select on public.players from anon, authenticated;
grant select (id, display_name, is_admin, created_at) on public.players to authenticated;

-- Survivor picks: your own always; everyone else's once the matchweek locks.
create policy own_or_locked_read on public.survivor_picks for select to authenticated using (
  entry_id in (select public.my_survivor_entry_ids())
  or (public.is_member() and now() >= public.survivor_lock_at(matchweek_id))
);
create policy own_insert on public.survivor_picks for insert to authenticated
  with check (entry_id in (select public.my_survivor_entry_ids()));
create policy own_update on public.survivor_picks for update to authenticated
  using (entry_id in (select public.my_survivor_entry_ids()))
  with check (entry_id in (select public.my_survivor_entry_ids()));
create policy own_delete on public.survivor_picks for delete to authenticated
  using (entry_id in (select public.my_survivor_entry_ids()));

-- PaB predictions: your own always; everyone else's once the fixture kicks off.
create policy own_or_kicked_off_read on public.pab_predictions for select to authenticated using (
  entry_id in (select public.my_pab_entry_ids())
  or (public.is_member() and now() >= public.pab_lock_at(week_id))
);
create policy own_insert on public.pab_predictions for insert to authenticated
  with check (entry_id in (select public.my_pab_entry_ids()));
create policy own_update on public.pab_predictions for update to authenticated
  using (entry_id in (select public.my_pab_entry_ids()))
  with check (entry_id in (select public.my_pab_entry_ids()));
create policy own_delete on public.pab_predictions for delete to authenticated
  using (entry_id in (select public.my_pab_entry_ids()));

create policy admin_read on public.audit_log for select to authenticated using (public.is_admin());

-- Only these writes are open to end users; everything else goes through the
-- service role (cron, admin actions) or the RPCs above.
revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant insert, update, delete on public.survivor_picks, public.pab_predictions to authenticated;
revoke all on all tables in schema public from anon;
revoke execute on function public.claim_player(), public.choose_pab_fixture(bigint, bigint) from public, anon;
grant execute on function public.claim_player(), public.choose_pab_fixture(bigint, bigint) to authenticated;

-- ───────────────────────────── Derived views ─────────────────────────────
-- security_invoker: the caller's RLS applies to the underlying tables.

create view public.survivor_standings with (security_invoker = true) as
with ticked as (
  select e.id as entry_id, count(distinct p.club_id) filter (where p.outcome = 'win') as ticked
  from public.survivor_entries e
  left join public.survivor_picks p on p.entry_id = e.id
  group by e.id
)
select e.season_id, e.id as entry_id, e.player_id, pl.display_name,
       t.ticked::int as clubs_ticked,
       (20 - t.ticked)::int as clubs_left,
       rank() over (partition by e.season_id order by 20 - t.ticked) as rank
from public.survivor_entries e
join ticked t on t.entry_id = e.id
join public.players pl on pl.id = e.player_id;

create view public.pab_week_points with (security_invoker = true) as
select w.season_id, w.id as week_id, w.week_number, e.id as entry_id, e.player_id,
       pr.home_goals as predicted_home, pr.away_goals as predicted_away,
       case when pr.id is null then 5
            else abs(pr.home_goals - f.home_goals) + abs(pr.away_goals - f.away_goals)
       end as points
from public.pab_weeks w
join public.fixtures f on f.id = w.fixture_id
join public.pab_entries e on e.season_id = w.season_id
left join public.pab_predictions pr on pr.week_id = w.id and pr.entry_id = e.id
where w.status = 'scored' and f.home_goals is not null and f.away_goals is not null;

create view public.pab_bot_week_points with (security_invoker = true) as
select w.season_id, w.id as week_id, w.week_number,
       abs(1 - f.home_goals) + abs(1 - f.away_goals) as points
from public.pab_weeks w
join public.fixtures f on f.id = w.fixture_id
where w.status = 'scored' and f.home_goals is not null and f.away_goals is not null;

create view public.pab_standings with (security_invoker = true) as
with humans as (
  select e.season_id, e.id as entry_id, pl.display_name,
         coalesce(sum(wp.points), 0)::int as total, false as is_bot
  from public.pab_entries e
  join public.players pl on pl.id = e.player_id
  left join public.pab_week_points wp on wp.entry_id = e.id
  group by e.season_id, e.id, pl.display_name
),
ranked as (
  select h.*, rank() over (partition by season_id order by total)::int as rank,
         total - min(total) over (partition by season_id) as gap_to_leader
  from humans h
),
bot as (
  select s.id as season_id, null::bigint as entry_id, 'The 1–1 bot'::text as display_name,
         coalesce((select sum(points) from public.pab_bot_week_points b where b.season_id = s.id), 0)::int as total,
         true as is_bot, null::int as rank, null::int as gap_to_leader
  from public.seasons s
)
select season_id, entry_id, display_name, total, is_bot, rank, gap_to_leader from ranked
union all
select season_id, entry_id, display_name, total, is_bot, rank, gap_to_leader from bot;

grant select on public.survivor_standings, public.pab_week_points,
  public.pab_bot_week_points, public.pab_standings to authenticated;
