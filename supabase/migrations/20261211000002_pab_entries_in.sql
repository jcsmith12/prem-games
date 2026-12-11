-- Who has submitted a Points are Bad prediction this week, without revealing
-- the scores (those stay hidden until kickoff by RLS).
create or replace function public.pab_submitted(p_week_id bigint) returns setof bigint
language sql stable security definer set search_path = public as $$
  select entry_id from public.pab_predictions
  where week_id = p_week_id and public.is_member()
$$;
revoke execute on function public.pab_submitted(bigint) from public, anon;
grant execute on function public.pab_submitted(bigint) to authenticated;
