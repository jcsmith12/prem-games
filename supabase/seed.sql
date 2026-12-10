-- Reference data: the 2026-27 season and its 20 clubs. No personal data here.
-- api_team_id is filled in by the fixture sync (WP3) after a by-hand check.
insert into public.seasons (label, api_season_year, is_current) values ('2026-27', 2026, true)
on conflict (label) do nothing;

insert into public.clubs (code, name, short_name, color) values
  ('ARS', 'Arsenal', 'Arsenal', '#EF0107'),
  ('AVL', 'Aston Villa', 'Villa', '#95BFE5'),
  ('BHA', 'Brighton & Hove Albion', 'Brighton', '#0057B8'),
  ('BOU', 'AFC Bournemouth', 'Bournemouth', '#DA291C'),
  ('BRE', 'Brentford', 'Brentford', '#E30613'),
  ('CHE', 'Chelsea', 'Chelsea', '#034694'),
  ('COV', 'Coventry City', 'Coventry', '#59CBE8'),
  ('CRY', 'Crystal Palace', 'Palace', '#1B458F'),
  ('EVE', 'Everton', 'Everton', '#003399'),
  ('FUL', 'Fulham', 'Fulham', '#F5F5F5'),
  ('HUL', 'Hull City', 'Hull', '#F5A12D'),
  ('IPS', 'Ipswich Town', 'Ipswich', '#3A64A3'),
  ('LEE', 'Leeds United', 'Leeds', '#FFCD00'),
  ('LIV', 'Liverpool', 'Liverpool', '#C8102E'),
  ('MCI', 'Manchester City', 'Man City', '#6CABDD'),
  ('MUN', 'Manchester United', 'Man United', '#DA291C'),
  ('NEW', 'Newcastle United', 'Newcastle', '#BBBBBB'),
  ('NFO', 'Nottingham Forest', 'Forest', '#DD0000'),
  ('SUN', 'Sunderland', 'Sunderland', '#EB172B'),
  ('TOT', 'Tottenham Hotspur', 'Spurs', '#E8EEF4')
on conflict (code) do nothing;
