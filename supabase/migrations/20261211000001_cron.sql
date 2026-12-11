-- Scheduled fixture sync, run from Supabase (Vercel's free plan only allows
-- daily crons). pg_cron fires, pg_net calls the app's sync route with a
-- bearer secret generated here and kept in Supabase Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- A random secret nobody has to see or copy.
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'cron_secret',
  'Bearer secret for /api/cron/sync-fixtures'
)
where not exists (select 1 from vault.secrets where name = 'cron_secret');

create or replace function public.cron_secret() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'
$$;
revoke execute on function public.cron_secret() from public, anon, authenticated;
grant execute on function public.cron_secret() to service_role;

-- Run once after the first deploy, e.g.
--   select public.schedule_sync('https://prem-games.vercel.app');
-- Re-run it if the site's address changes.
create or replace function public.schedule_sync(site_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  call text := format(
    $f$select net.http_post(
         url := %L || '/api/cron/sync-fixtures?scope=%%s',
         headers := jsonb_build_object('Authorization', 'Bearer ' || public.cron_secret()),
         timeout_milliseconds := 290000)$f$,
    rtrim(site_url, '/'));
begin
  if site_url !~ '^https://' then
    raise exception 'site_url must start with https://';
  end if;
  perform cron.schedule('sync-fixtures-auto', '*/15 * * * *', format(call, 'auto'));
  perform cron.schedule('sync-fixtures-full', '0 3 * * *', format(call, 'full'));
end $$;
revoke execute on function public.schedule_sync(text) from public, anon, authenticated;
