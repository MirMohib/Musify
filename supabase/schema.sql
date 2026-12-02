/**
 * Musify Supabase Cloud Sync Schema & Row-Level Security (RLS)
 * Paste and run this once in Supabase Dashboard -> SQL Editor for unlimited JSONB library sync.
 * (Note: Even before running this script, Musify automatically falls back to encrypted auth user_metadata!)
 */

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
