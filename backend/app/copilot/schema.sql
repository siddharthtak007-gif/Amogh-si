-- Run this once in your Supabase SQL Editor to enable Quant Co-Pilot persistence & Kill-Switch.

create table if not exists public.paper_trades (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  trade_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  symbol text not null,
  option_symbol text not null,
  option_type text not null check (option_type in ('CE', 'PE')),
  strike numeric(12, 2) not null,
  side text not null default 'BUY' check (side in ('BUY', 'SELL')),
  lot_size integer not null check (lot_size > 0),
  lots integer not null check (lots > 0),
  qty integer not null check (qty > 0),
  entry_price numeric(12, 2) not null,
  stop_loss numeric(12, 2) not null,
  target_price numeric(12, 2) not null,
  exit_price numeric(12, 2),
  current_ltp numeric(12, 2),
  net_pnl numeric(14, 2) not null default 0,
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED_TP', 'CLOSED_SL', 'CLOSED_MANUAL')),
  score integer,
  tm_target_prob numeric(5, 2),
  tm_expected_value numeric(14, 2),
  thesis text,
  instrument_key text
);

create index if not exists idx_paper_trades_trade_date on public.paper_trades (trade_date);
create index if not exists idx_paper_trades_status on public.paper_trades (status);

-- Keep RLS enabled. Backend uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS safely.
alter table public.paper_trades enable row level security;

-- Optional: allow anon read only if needed for testing in a dev project.
-- For production, leave public policies off and only access through the FastAPI backend.
