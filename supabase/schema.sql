/**
 * Musify Supabase Cloud Sync + Super Admin Device Telemetry Schema & RLS
 * Paste and run this script once in Supabase Dashboard -> SQL Editor -> Run.
 */

-- ============================================================================
-- 1. USER LIBRARY CLOUD SYNC (Per-User RLS)
-- ============================================================================

create table if not exists public.musify_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.musify_user_state enable row level security;

drop policy if exists "Users can view their own Musify state" on public.musify_user_state;
create policy "Users can view their own Musify state"
  on public.musify_user_state
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own Musify state" on public.musify_user_state;
create policy "Users can insert their own Musify state"
  on public.musify_user_state
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Musify state" on public.musify_user_state;
create policy "Users can update their own Musify state"
  on public.musify_user_state
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);


-- ============================================================================
-- 2. SUPER ADMIN DEVICE FLEET TELEMETRY (Zero Public Read Access)
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.musify_devices (
  device_id text primary key,
  platform text not null default 'unknown',
  device_name text not null default 'Unknown Device',
  device_model text,
  brand text,
  os_name text,
  os_version text,
  device_type text not null default 'Phone',
  app_version text not null default '1.0.0',
  ota_update_id text,
  ota_channel text,
  user_id uuid,
  user_email text,
  user_name text,
  now_playing text,
  is_playing boolean not null default false,
  launch_count integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists idx_musify_devices_last_seen
  on public.musify_devices (last_seen_at desc);

create index if not exists idx_musify_devices_platform
  on public.musify_devices (platform);

-- Strict RLS: NO direct SELECT / INSERT / UPDATE / DELETE policies for anon or authenticated!
-- App writes go through the SECURITY DEFINER heartbeat RPC; admin reads use the service role key.
alter table public.musify_devices enable row level security;

-- ----------------------------------------------------------------------------
-- RPC 1: Write-only Device Heartbeat (Called by Musify App via Direct OTA)
-- ----------------------------------------------------------------------------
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
begin
  if length(v_clean_id) < 8 then
    return;
  end if;

  insert into public.musify_devices (
    device_id,
    platform,
    device_name,
    device_model,
    brand,
    os_name,
    os_version,
    device_type,
    app_version,
    ota_update_id,
    ota_channel,
    user_id,
    user_email,
    user_name,
    now_playing,
    is_playing,
    launch_count,
    first_seen_at,
    last_seen_at
  )
  values (
    v_clean_id,
    left(lower(trim(coalesce(p_platform, 'unknown'))), 32),
    left(trim(coalesce(nullif(p_device_name, ''), 'Unknown Device')), 120),
    left(nullif(trim(coalesce(p_device_model, '')), ''), 120),
    left(nullif(trim(coalesce(p_brand, '')), ''), 80),
    left(nullif(trim(coalesce(p_os_name, '')), ''), 64),
    left(nullif(trim(coalesce(p_os_version, '')), ''), 64),
    left(trim(coalesce(nullif(p_device_type, ''), 'Phone')), 32),
    left(trim(coalesce(nullif(p_app_version, ''), '1.0.0')), 32),
    left(nullif(trim(coalesce(p_ota_update_id, '')), ''), 64),
    left(nullif(trim(coalesce(p_ota_channel, '')), ''), 64),
    p_user_id,
    left(nullif(trim(coalesce(p_user_email, '')), ''), 160),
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
end;
$$;

revoke all on function public.report_musify_device_heartbeat(
  text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, boolean, boolean
) from public;
grant execute on function public.report_musify_device_heartbeat(
  text, text, text, text, text, text, text, text, text, text, text, uuid, text, text, text, boolean, boolean
) to anon, authenticated;


-- ----------------------------------------------------------------------------
-- Admin access, remote config, analytics, insights and crash reports:
-- run supabase/dashboard_features.sql after this file.
-- (Old password-based admin RPCs were removed for security.)
-- ----------------------------------------------------------------------------
