create table if not exists public.dashboard_state (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.dashboard_state
  add column if not exists owner_id uuid references auth.users(id) on delete cascade default auth.uid();

alter table public.dashboard_state enable row level security;

drop policy if exists "Shared dashboard can read" on public.dashboard_state;
drop policy if exists "Shared dashboard can insert" on public.dashboard_state;
drop policy if exists "Shared dashboard can update" on public.dashboard_state;
drop policy if exists "Account can read own dashboard" on public.dashboard_state;
drop policy if exists "Account can create own dashboard" on public.dashboard_state;
drop policy if exists "Account can update own dashboard" on public.dashboard_state;

revoke all on public.dashboard_state from public, anon;
grant select, insert, update on public.dashboard_state to authenticated;

create policy "Account can read own dashboard"
on public.dashboard_state for select
to authenticated
using (auth.uid() = owner_id);

create policy "Account can create own dashboard"
on public.dashboard_state for insert
to authenticated
with check (auth.uid() = owner_id);

create policy "Account can update own dashboard"
on public.dashboard_state for update
to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dashboard_state'
  ) then
    alter publication supabase_realtime add table public.dashboard_state;
  end if;
end;
$$;
