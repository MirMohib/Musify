/**
 * Musify Admin Dashboard v2: remote config, analytics, content insights,
 * API health and crash reports, and secure admin access.
 *
 * Run this ONCE in Supabase Dashboard -> SQL Editor (after schema.sql). Safe to re-run.
 *
 * Security model:
 *  - The app (anon/authenticated) can only: read the public app config, send heartbeats,
 *    and send anonymous aggregated events (no user ids, no device ids).
 *  - All admin reads/writes go through the dashboard server using the Supabase
 *    SERVICE ROLE / SECRET key (stored only in Vercel env vars). Admin functions are
 *    granted to service_role only.
 *  - The old password-based admin RPCs and the musify_admin_config table are removed.
 */

create extension if not exists pgcrypto with schema extensions;

-- ============================================================================
-- 0. REMOVE OLD PASSWORD-BASED ADMIN ACCESS (password was public in the repo)
-- ============================================================================
drop function if exists public.admin_list_musify_devices(text, text);
drop function if exists public.admin_remove_musify_device(text, text, text);
drop table if exists public.musify_admin_config;


-- ============================================================================
-- 1. REMOTE APP CONFIG (read by every app on launch; written by dashboard only)
-- ============================================================================
create table if not exists public.musify_app_config (
  id smallint primary key default 1 check (id = 1),
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.musify_app_config enable row level security;

insert into public.musify_app_config (id, config)
values (1, '{}'::jsonb)
on conflict (id) do nothing;

create or replace function public.get_musify_app_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select config || jsonb_build_object('updatedAt', updated_at) from public.musify_app_config where id = 1),
    '{}'::jsonb
  );
$$;
revoke all on function public.get_musify_app_config() from public;
grant execute on function public.get_musify_app_config() to anon, authenticated;


-- ============================================================================
-- 2. DAILY ACTIVITY (powers DAU / WAU / retention / OTA adoption charts)
-- ============================================================================
create table if not exists public.musify_device_daily (
  device_id text not null,
  day date not null,
  platform text,
  app_version text,
  ota_update_id text,
  primary key (device_id, day)
);
create index if not exists idx_musify_device_daily_day on public.musify_device_daily (day);
alter table public.musify_device_daily enable row level security;

-- Heartbeat v2: same signature (old app builds keep working), but user id + email now come
-- from the caller's verified login token instead of the request body (can't be faked).
create or replace function public.report_musify_device_heartbeat(
  p_device_id text,
  p_platform text default 'unknown',
  p_device_name text default 'Unknown Device',
  p_device_model text default null,
  p_brand text default null,
  p_os_name text default null,
  p_os_version text default null,
  p_device_type text default 'Phone',
  p_app_version text default '1.0.0',
  p_ota_update_id text default null,
  p_ota_channel text default null,
  p_user_id uuid default null,
  p_user_email text default null,
  p_user_name text default null,
  p_now_playing text default null,
  p_is_playing boolean default false,
  p_is_launch boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean_id text := left(trim(coalesce(p_device_id, '')), 128);
  v_uid uuid := auth.uid();
  v_email text := case when auth.uid() is not null then left(nullif(trim(coalesce(auth.jwt() ->> 'email', '')), ''), 160) else null end;
  v_platform text := left(lower(trim(coalesce(p_platform, 'unknown'))), 32);
  v_version text := left(trim(coalesce(nullif(p_app_version, ''), '1.0.0')), 32);
  v_ota text := left(nullif(trim(coalesce(p_ota_update_id, '')), ''), 64);
begin
  if length(v_clean_id) < 8 then
    return;
  end if;

  insert into public.musify_devices (
    device_id, platform, device_name, device_model, brand, os_name, os_version,
    device_type, app_version, ota_update_id, ota_channel, user_id, user_email,
    user_name, now_playing, is_playing, launch_count, first_seen_at, last_seen_at
  )
  values (
    v_clean_id,
    v_platform,
    left(trim(coalesce(nullif(p_device_name, ''), 'Unknown Device')), 120),
    left(nullif(trim(coalesce(p_device_model, '')), ''), 120),
    left(nullif(trim(coalesce(p_brand, '')), ''), 80),
    left(nullif(trim(coalesce(p_os_name, '')), ''), 64),
    left(nullif(trim(coalesce(p_os_version, '')), ''), 64),
    left(trim(coalesce(nullif(p_device_type, ''), 'Phone')), 32),
    v_version,
    v_ota,
    left(nullif(trim(coalesce(p_ota_channel, '')), ''), 64),
    v_uid,
    v_email,
    left(nullif(trim(coalesce(p_user_name, '')), ''), 120),
    left(nullif(trim(coalesce(p_now_playing, '')), ''), 200),
    coalesce(p_is_playing, false),
    1,
    now(),
    now()
  )
  on conflict (device_id) do update set
    platform = excluded.platform,
    device_name = excluded.device_name,
    device_model = coalesce(excluded.device_model, public.musify_devices.device_model),
    brand = coalesce(excluded.brand, public.musify_devices.brand),
    os_name = coalesce(excluded.os_name, public.musify_devices.os_name),
    os_version = coalesce(excluded.os_version, public.musify_devices.os_version),
    device_type = excluded.device_type,
    app_version = excluded.app_version,
    ota_update_id = excluded.ota_update_id,
    ota_channel = excluded.ota_channel,
    user_id = excluded.user_id,
    user_email = excluded.user_email,
    user_name = excluded.user_name,
    now_playing = excluded.now_playing,
    is_playing = excluded.is_playing,
    launch_count = public.musify_devices.launch_count + (case when coalesce(p_is_launch, false) then 1 else 0 end),
    last_seen_at = now();

  insert into public.musify_device_daily (device_id, day, platform, app_version, ota_update_id)
  values (v_clean_id, (now() at time zone 'utc')::date, v_platform, v_version, v_ota)
  on conflict (device_id, day) do update set
    platform = excluded.platform,
    app_version = excluded.app_version,
    ota_update_id = excluded.ota_update_id;
end;
$$;

revoke all on function public.report_musify_device_heartbeat(
  text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, boolean, boolean
) from public;
grant execute on function public.report_musify_device_heartbeat(
  text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, boolean, boolean
) to anon, authenticated;


-- ============================================================================
-- 3. ANONYMOUS AGGREGATED EVENTS (content insights, API health, crash reports)
--    Nothing here stores a user id or device id.
-- ============================================================================
create table if not exists public.musify_track_daily (
  day date not null,
  track_key text not null,
  title text,
  artist text,
  source text,
  plays integer not null default 0,
  primary key (day, track_key)
);
alter table public.musify_track_daily enable row level security;

create table if not exists public.musify_search_daily (
  day date not null,
  query text not null,
  searches integer not null default 0,
  zero_results integer not null default 0,
  primary key (day, query)
);
alter table public.musify_search_daily enable row level security;

create table if not exists public.musify_health_daily (
  day date not null,
  source text not null,
  metric text not null,
  count integer not null default 0,
  primary key (day, source, metric)
);
alter table public.musify_health_daily enable row level security;

create table if not exists public.musify_error_reports (
  fingerprint text primary key,
  message text not null,
  stack text,
  kind text,
  platform text,
  app_version text,
  ota_update_id text,
  occurrences integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved boolean not null default false
);
create index if not exists idx_musify_error_reports_last_seen on public.musify_error_reports (last_seen_at desc);
alter table public.musify_error_reports enable row level security;

create or replace function public.log_musify_events(p_events jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ev jsonb;
  v_day date := (now() at time zone 'utc')::date;
  v_type text;
  v_text text;
  v_results integer;
  v_metric text;
  v_msg text;
  v_stack text;
begin
  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    return;
  end if;

  for v_ev in select value from jsonb_array_elements(p_events) limit 100 loop
    begin
      v_type := v_ev ->> 'type';

      if v_type = 'play' then
        v_text := left(trim(coalesce(v_ev ->> 'key', '')), 200);
        if length(v_text) > 0 then
          insert into public.musify_track_daily (day, track_key, title, artist, source, plays)
          values (
            v_day,
            v_text,
            left(nullif(trim(coalesce(v_ev ->> 'title', '')), ''), 200),
            left(nullif(trim(coalesce(v_ev ->> 'artist', '')), ''), 200),
            left(nullif(trim(coalesce(v_ev ->> 'source', '')), ''), 32),
            1
          )
          on conflict (day, track_key) do update set
            plays = public.musify_track_daily.plays + 1,
            title = coalesce(excluded.title, public.musify_track_daily.title),
            artist = coalesce(excluded.artist, public.musify_track_daily.artist);
        end if;

      elsif v_type = 'search' then
        v_text := left(lower(regexp_replace(trim(coalesce(v_ev ->> 'query', '')), '\s+', ' ', 'g')), 100);
        v_results := case when (v_ev ->> 'results') ~ '^\d{1,6}$' then (v_ev ->> 'results')::integer else 1 end;
        if length(v_text) >= 2 then
          insert into public.musify_search_daily (day, query, searches, zero_results)
          values (v_day, v_text, 1, case when v_results = 0 then 1 else 0 end)
          on conflict (day, query) do update set
            searches = public.musify_search_daily.searches + 1,
            zero_results = public.musify_search_daily.zero_results + (case when v_results = 0 then 1 else 0 end);
        end if;

      elsif v_type = 'health' then
        v_metric := v_ev ->> 'metric';
        if v_metric in ('stream_ok', 'stream_fail', 'search_ok', 'search_fail') then
          insert into public.musify_health_daily (day, source, metric, count)
          values (v_day, left(coalesce(nullif(trim(v_ev ->> 'source'), ''), 'unknown'), 32), v_metric, 1)
          on conflict (day, source, metric) do update set
            count = public.musify_health_daily.count + 1;
        end if;

      elsif v_type = 'error' then
        v_msg := left(trim(coalesce(v_ev ->> 'message', '')), 500);
        v_stack := left(coalesce(v_ev ->> 'stack', ''), 4000);
        if length(v_msg) > 0 then
          insert into public.musify_error_reports (
            fingerprint, message, stack, kind, platform, app_version, ota_update_id
          )
          values (
            md5(v_msg || '|' || left(v_stack, 300)),
            v_msg,
            nullif(v_stack, ''),
            left(nullif(trim(coalesce(v_ev ->> 'kind', '')), ''), 32),
            left(nullif(trim(coalesce(v_ev ->> 'platform', '')), ''), 32),
            left(nullif(trim(coalesce(v_ev ->> 'appVersion', '')), ''), 32),
            left(nullif(trim(coalesce(v_ev ->> 'otaUpdateId', '')), ''), 64)
          )
          on conflict (fingerprint) do update set
            occurrences = public.musify_error_reports.occurrences + 1,
            last_seen_at = now(),
            platform = excluded.platform,
            app_version = excluded.app_version,
            ota_update_id = excluded.ota_update_id,
            resolved = false;
        end if;
      end if;
    exception when others then
      -- Skip one malformed event without failing the whole batch.
      null;
    end;
  end loop;
end;
$$;
revoke all on function public.log_musify_events(jsonb) from public;
grant execute on function public.log_musify_events(jsonb) to anon, authenticated;


-- ============================================================================
-- 4. ADMIN AGGREGATES (service_role only — called by the dashboard server)
-- ============================================================================
create or replace function public.admin_musify_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 30), 180));
  v_today date := (now() at time zone 'utc')::date;
  v_result jsonb;
begin
  select jsonb_build_object(
    'days', v_days,
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day::date,
        'active', coalesce(a.active, 0),
        'newInstalls', coalesce(n.installs, 0)
      ) order by d.day)
      from generate_series(v_today - (v_days - 1), v_today, interval '1 day') as d(day)
      left join (
        select day, count(*)::int as active
        from public.musify_device_daily
        where day > v_today - v_days
        group by day
      ) a on a.day = d.day::date
      left join (
        select (first_seen_at at time zone 'utc')::date as day, count(*)::int as installs
        from public.musify_devices
        where first_seen_at > now() - make_interval(days => v_days + 1)
        group by 1
      ) n on n.day = d.day::date
    ), '[]'::jsonb),
    'dau', (select count(*) from public.musify_device_daily where day = v_today),
    'wau', (select count(distinct device_id) from public.musify_device_daily where day > v_today - 7),
    'mau', (select count(distinct device_id) from public.musify_device_daily where day > v_today - 30),
    'platforms', coalesce((
      select jsonb_agg(jsonb_build_object('platform', platform, 'devices', c) order by c desc)
      from (
        select coalesce(platform, 'unknown') as platform, count(*)::int as c
        from public.musify_devices
        where last_seen_at > now() - interval '30 days'
        group by 1
      ) p
    ), '[]'::jsonb),
    'ota', coalesce((
      select jsonb_agg(jsonb_build_object(
        'updateId', o.update_id,
        'devices', o.c,
        'firstSeen', f.first_day
      ) order by o.c desc)
      from (
        select coalesce(ota_update_id, 'base') as update_id, count(*)::int as c
        from public.musify_devices
        where last_seen_at > now() - interval '7 days'
        group by 1
        order by 2 desc
        limit 12
      ) o
      left join (
        select coalesce(ota_update_id, 'base') as update_id, min(day) as first_day
        from public.musify_device_daily
        group by 1
      ) f on f.update_id = o.update_id
    ), '[]'::jsonb),
    'retention', (
      select jsonb_build_object(
        'cohort', count(*),
        'day1', count(*) filter (where exists (
          select 1 from public.musify_device_daily dd
          where dd.device_id = c.device_id and dd.day = c.first_day + 1
        )),
        'day7', count(*) filter (where exists (
          select 1 from public.musify_device_daily dd
          where dd.device_id = c.device_id and dd.day >= c.first_day + 7
        ))
      )
      from (
        select device_id, min(day) as first_day
        from public.musify_device_daily
        group by device_id
        having min(day) between v_today - 37 and v_today - 7
      ) c
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_musify_insights(p_days integer default 7)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with params as (
    select greatest(1, least(coalesce(p_days, 7), 90)) as days,
           (now() at time zone 'utc')::date as today
  )
  select jsonb_build_object(
    'days', (select days from params),
    'totalPlays', (select coalesce(sum(plays), 0) from public.musify_track_daily, params where day > today - days),
    'totalSearches', (select coalesce(sum(searches), 0) from public.musify_search_daily, params where day > today - days),
    'topTracks', coalesce((
      select jsonb_agg(t order by t.plays desc) from (
        select track_key as key, max(title) as title, max(artist) as artist, max(source) as source, sum(plays)::int as plays
        from public.musify_track_daily, params
        where day > today - days
        group by track_key
        order by sum(plays) desc
        limit 20
      ) t
    ), '[]'::jsonb),
    'topArtists', coalesce((
      select jsonb_agg(a order by a.plays desc) from (
        select coalesce(artist, 'Unknown') as artist, sum(plays)::int as plays, count(distinct track_key)::int as tracks
        from public.musify_track_daily, params
        where day > today - days
        group by 1
        order by sum(plays) desc
        limit 15
      ) a
    ), '[]'::jsonb),
    'topSearches', coalesce((
      select jsonb_agg(s order by s.searches desc) from (
        select query, sum(searches)::int as searches, sum(zero_results)::int as "zeroResults"
        from public.musify_search_daily, params
        where day > today - days
        group by query
        order by sum(searches) desc
        limit 20
      ) s
    ), '[]'::jsonb),
    'missingSearches', coalesce((
      select jsonb_agg(m order by m."zeroResults" desc) from (
        select query, sum(searches)::int as searches, sum(zero_results)::int as "zeroResults"
        from public.musify_search_daily, params
        where day > today - days
        group by query
        having sum(zero_results) > 0
        order by sum(zero_results) desc
        limit 20
      ) m
    ), '[]'::jsonb)
  );
$$;

create or replace function public.admin_musify_health(p_days integer default 7)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with params as (
    select greatest(1, least(coalesce(p_days, 7), 90)) as days,
           (now() at time zone 'utc')::date as today
  )
  select jsonb_build_object(
    'days', (select days from params),
    'sources', coalesce((
      select jsonb_agg(s order by s."streamFail" desc, s."streamOk" desc) from (
        select source,
               coalesce(sum(count) filter (where metric = 'stream_ok'), 0)::int as "streamOk",
               coalesce(sum(count) filter (where metric = 'stream_fail'), 0)::int as "streamFail",
               coalesce(sum(count) filter (where metric = 'search_ok'), 0)::int as "searchOk",
               coalesce(sum(count) filter (where metric = 'search_fail'), 0)::int as "searchFail"
        from public.musify_health_daily, params
        where day > today - days
        group by source
      ) s
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(d order by d.day) from (
        select day,
               coalesce(sum(count) filter (where metric = 'stream_ok'), 0)::int as "streamOk",
               coalesce(sum(count) filter (where metric = 'stream_fail'), 0)::int as "streamFail"
        from public.musify_health_daily, params
        where day > today - days
        group by day
      ) d
    ), '[]'::jsonb),
    'errors', coalesce((
      select jsonb_agg(e order by e.last_seen_at desc) from (
        select fingerprint, message, stack, kind, platform, app_version, ota_update_id,
               occurrences, first_seen_at, last_seen_at, resolved
        from public.musify_error_reports
        where not resolved
        order by last_seen_at desc
        limit 50
      ) e
    ), '[]'::jsonb),
    'resolvedErrors', (select count(*) from public.musify_error_reports where resolved)
  );
$$;

revoke all on function public.admin_musify_analytics(integer) from public, anon, authenticated;
revoke all on function public.admin_musify_insights(integer) from public, anon, authenticated;
revoke all on function public.admin_musify_health(integer) from public, anon, authenticated;
grant execute on function public.admin_musify_analytics(integer) to service_role;
grant execute on function public.admin_musify_insights(integer) to service_role;
grant execute on function public.admin_musify_health(integer) to service_role;

-- ============================================================================
-- 5. TABLE PERMISSIONS FOR THE DASHBOARD (service_role only)
--    Newer Supabase projects don't grant table access automatically, so the
--    dashboard's secret key gets "permission denied" without these.
--    anon / authenticated get NO direct table access (the app uses the RPCs above).
-- ============================================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.musify_devices,
  public.musify_device_daily,
  public.musify_app_config,
  public.musify_track_daily,
  public.musify_search_daily,
  public.musify_health_daily,
  public.musify_error_reports
to service_role;

-- Optional housekeeping: keep 180 days of daily aggregates. Run manually or via pg_cron.
-- delete from public.musify_device_daily where day < current_date - 180;
-- delete from public.musify_track_daily  where day < current_date - 180;
-- delete from public.musify_search_daily where day < current_date - 180;
-- delete from public.musify_health_daily where day < current_date - 180;
