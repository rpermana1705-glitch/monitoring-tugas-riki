create table if not exists public.dashboard_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.dashboard_state enable row level security;

drop policy if exists "Shared dashboard can read" on public.dashboard_state;
create policy "Shared dashboard can read"
on public.dashboard_state for select
to anon
using (true);

drop policy if exists "Shared dashboard can insert" on public.dashboard_state;
create policy "Shared dashboard can insert"
on public.dashboard_state for insert
to anon
with check (true);

drop policy if exists "Shared dashboard can update" on public.dashboard_state;
create policy "Shared dashboard can update"
on public.dashboard_state for update
to anon
using (true)
with check (true);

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
  end;
end $$;
