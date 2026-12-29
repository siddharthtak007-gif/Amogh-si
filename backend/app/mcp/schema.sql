-- Optional Supabase schema for persistent encrypted per-user NSE MCP configurations.
-- Apply once in the Supabase SQL Editor. Until applied, the backend falls back to an
-- encrypted in-memory dev store automatically.

create table if not exists public.mcp_configs (
  user_id text primary key,
  server_url text not null,
  transport text not null default 'auto',
  auth_header_encrypted text not null default '',
  custom_headers_encrypted text not null default '',
  poll_interval_sec integer not null default 5,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.mcp_configs enable row level security;

-- Lock table down to service_role only (backend encrypts secrets & handles auth).
drop policy if exists "mcp_configs_service_only" on public.mcp_configs;
create policy "mcp_configs_service_only"
  on public.mcp_configs
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');
