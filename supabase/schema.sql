-- Super Formula · Supabase setup
-- Paste this whole file into: Supabase Dashboard → SQL Editor → New query → Run.
-- It is safe to run again: tables, functions and policies are recreated or replaced.
-- It does NOT store passwords. Passwords are handled only by Supabase Auth.

-- ───────────────────────────── 1. Player profiles ─────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  username_lower text generated always as (lower(username)) stored,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[A-Za-z0-9_]{3,20}$')
);

create unique index if not exists profiles_username_lower_key on public.profiles (username_lower);

alter table public.profiles enable row level security;

-- Everyone can see usernames (needed for the leaderboard and online race names).
-- Email addresses are NOT stored in this table.
drop policy if exists "Profiles are public" on public.profiles;
create policy "Profiles are public"
  on public.profiles for select
  to anon, authenticated
  using (true);

-- A player can update only their own profile row.
drop policy if exists "Players update own profile" on public.profiles;
create policy "Players update own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

grant select on public.profiles to anon, authenticated;
grant update (username) on public.profiles to authenticated;

-- Create a profile row automatically when a new auth user is created.
-- The username comes from the sign-up metadata (options.data.username in supabase-js).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uname text;
begin
  uname := trim(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if uname !~ '^[A-Za-z0-9_]{3,20}$' then
    uname := 'player_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  insert into public.profiles (id, username)
  values (new.id, uname);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Login with a username: the game asks this function for the matching email, then
-- calls the normal Supabase email + password login. Only this exact lookup is allowed.
create or replace function public.email_for_login(p_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text
  from auth.users u
  join public.profiles p on p.id = u.id
  where p.username_lower = lower(trim(p_username))
  limit 1;
$$;

revoke all on function public.email_for_login(text) from public;
grant execute on function public.email_for_login(text) to anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ───────────────────────── 2. Track Time leaderboard ─────────────────────────
-- Only Track Time runs are saved here. The check constraint on `mode` makes that
-- rule explicit in the database.
create table if not exists public.track_time_laps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  track_id text not null,
  lap_time_ms integer not null check (lap_time_ms between 20000 and 1800000),
  driver_id text,
  assists text,
  mode text not null default 'track_time' check (mode = 'track_time'),
  achieved_at timestamptz not null default now()
);

create index if not exists track_time_laps_track_time_idx
  on public.track_time_laps (track_id, lap_time_ms);

alter table public.track_time_laps enable row level security;

drop policy if exists "Track Time laps are public" on public.track_time_laps;
create policy "Track Time laps are public"
  on public.track_time_laps for select
  to anon, authenticated
  using (true);

-- A logged-in player can add laps only for their own user id.
drop policy if exists "Players insert own Track Time laps" on public.track_time_laps;
create policy "Players insert own Track Time laps"
  on public.track_time_laps for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Players delete own Track Time laps" on public.track_time_laps;
create policy "Players delete own Track Time laps"
  on public.track_time_laps for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.track_time_laps to anon, authenticated;
grant insert, delete on public.track_time_laps to authenticated;

-- One row per player and circuit: that player's fastest lap.
-- security_invoker means the row level security rules above still apply.
create or replace view public.track_time_leaderboard
with (security_invoker = true) as
select distinct on (l.track_id, l.user_id)
  l.track_id,
  l.user_id,
  p.username,
  l.lap_time_ms,
  l.driver_id,
  l.assists,
  l.achieved_at
from public.track_time_laps l
join public.profiles p on p.id = l.user_id
order by l.track_id, l.user_id, l.lap_time_ms asc, l.achieved_at asc;

grant select on public.track_time_leaderboard to anon, authenticated;

-- ─────────────────────── 3. Online race rooms (Realtime) ───────────────────────
-- Online races use private Realtime channels named "race:<ROOM CODE>".
-- Only logged-in players may read or send on these channels.
-- Current Supabase projects have RLS enabled on realtime.messages by default.
alter table realtime.messages enable row level security;

drop policy if exists "Logged-in players receive race broadcasts" on realtime.messages;
create policy "Logged-in players receive race broadcasts"
  on realtime.messages for select
  to authenticated
  using (realtime.topic() like 'race:%');

drop policy if exists "Logged-in players send race broadcasts" on realtime.messages;
create policy "Logged-in players send race broadcasts"
  on realtime.messages for insert
  to authenticated
  with check (realtime.topic() like 'race:%');

-- Ask the API to see the new tables and functions straight away.
notify pgrst, 'reload schema';
