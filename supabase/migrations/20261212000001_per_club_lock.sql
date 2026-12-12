-- Q4 decided (2026-12-12): a Survivor pick locks at its own club's kickoff,
-- not at the matchweek's first kickoff. Until a club's game starts you can
-- pick it or switch to it; once your picked club's game starts, the pick is
-- fixed. Other players' picks are revealed one game at a time, at kickoff.
-- Points are Bad is unchanged: predictions lock at the chosen game's kickoff.

-- Kickoff of a fixture, readable by the lock trigger and the read policy.
create or replace function public.fixture_kickoff(p_fixture_id bigint) returns timestamptz
language sql stable security definer set search_path = public as $$
  select kickoff from public.fixtures where id = p_fixture_id
$$;

-- Not security definer: it must see the caller's role, and its reads run under the caller's RLS.
create or replace function public.survivor_pick_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_fixture public.fixtures;
begin
  if not public.is_end_user() then
    return coalesce(new, old);
  end if;

  -- You can't change or remove a pick once its game has started.
  if tg_op in ('UPDATE', 'DELETE')
     and now() >= public.fixture_kickoff(old.fixture_id) then
    raise exception 'Survivor pick is locked: that game has started' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  -- You can't pick a club whose game has started.
  if now() >= public.fixture_kickoff(new.fixture_id) then
    raise exception 'Survivor pick is locked: that game has started' using errcode = 'P0001';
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

-- Survivor picks: your own always; everyone else's once that pick's game kicks off.
drop policy if exists own_or_locked_read on public.survivor_picks;
create policy own_or_locked_read on public.survivor_picks for select to authenticated using (
  entry_id in (select public.my_survivor_entry_ids())
  or (public.is_member() and now() >= public.fixture_kickoff(fixture_id))
);
