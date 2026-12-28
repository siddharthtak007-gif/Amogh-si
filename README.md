# AMOGH — F&O Predictive Desk & Order-Block Terminal

**AMOGH** is a full-stack, low-latency **Futures & Options (F&O)** analytics platform featuring a live WebSocket trading desk, an isolated **212-stock Order-Block Breadth & Flow Terminal (Advance Mode)**, an optional **NSE MCP 5-Year AI Analyst**, and a dark obsidian / royal-blue glassmorphic UI with polished Light Mode support.

> **Disclaimer:** AMOGH is an educational and analytics tool — **not SEBI-registered financial advice**. No model can guarantee 100% accuracy in live markets. Always manage risk, respect Stop Loss levels, and paper-trade first.

---

## Table of Contents

1. [Key Features](#key-features)
2. [Architecture Overview](#architecture-overview)
3. [Tech Stack](#tech-stack)
4. [Quick Start (Windows PowerShell)](#quick-start-windows-powershell)
5. [Environment Variables](#environment-variables)
6. [API & WebSocket Reference](#api--websocket-reference)
7. [Trading Glossary (Screen Guide)](#trading-glossary-screen-guide)
8. [Efficiency, Performance & Accuracy](#efficiency-performance--accuracy)
9. [Project Structure](#project-structure)
10. [Troubleshooting](#troubleshooting)

---

## Key Features

### Pre-Login Landing & Auth
- Dark obsidian + royal-blue/cobalt glassmorphic interface with full **Light Mode** (`#FAF9F7` alabaster canvas & WCAG AA+ contrast).
- Interactive 3D hero showcase powered by a native **WebGL volumetric light-field shader** + layered `preserve-3d` glassmorphic cards with pointer-reactive specular sheen.
- Inertial smooth scrolling (`SmoothScrollProvider`) and spring-smoothed Framer Motion scroll parallax (`useScroll` → `useTransform` → `useSpring`).
- Supabase-backed Register / Login flow protecting `/dashboard`.

### Core Live F&O Dashboard (`/dashboard`)
- **Top Bar & Ticker Strip:** Live connection status, symbol switcher (`NIFTY`, `BANKNIFTY`, `RELIANCE`, `TCS`, etc.), quick-metrics strip (`Spot`, `Confidence`, `PCR OI`, `Max Pain`, `VWAP`, `ATM IV`, `Latency`), Dark/Light toggle, Guided Onboarding Tour (`react-joyride`), and **Advance Mode** toggle.
- **3-Column Primary KPI Row** (with 3D perspective hover tilt):
  1. Stepped intraday spot momentum area chart.
  2. Thick rounded-cap radial AI signal confidence gauge + Entry/SL/Target strip.
  3. Segmented Call OI / Put OI / ΔOI breakdown bar.
- **Live Trade Indication Card:** Clear **BUY CE** / **BUY PE** bias, Entry, Stop Loss (EXIT), Targets 1/2/3, option leg strike/premium levels, and Risk:Reward check.
- **Interactive Candlestick Chart:** `lightweight-charts` v4 with live Entry, SL, T1/T2/T3, and trailing SL overlays (auto-adapts to Dark & Light Mode).
- **Option Chain Table:** CE/PE OI, ΔOI, LTP, IV, ATM strike highlight, and vertical depth sparklines.
- **Live Signal Feed:** Ranked setups with animated horizontal confidence progress bars and discard reasons.

### Advance Mode — 212-Stock Order-Block Breadth & Flow Terminal
Accessible via the **Advance Mode** toggle on `/dashboard`:
- **Top Bar:** Instant search across **212 NSE F&O stocks** (`/` shortcut), `F&O DATA` & `GAP RATE %` pills, and live paired `BULLISH` / `BEARISH` counters.
- **Zone 1 (Left Flow Canvas):** Time-indexed (`10:00 — 15:00 IST`) diverging green (bullish) and red (bearish) splines with glow, hover dimming, and dark floating tooltip.
- **Zone 2 (Center Spine):** Vertical depth histogram split green (top) / red (bottom) with curved connectors into Zone 3.
- **Zone 3 (Right Treemap + Hero Column):** Dense Bullish/Bearish rectangular tiles (ticker, `%`, volume ratio, buildup label) plus a 6-card **Hero Column** (`FORTIS`, `ICICI`, `UNOMINDA`, `FORCEMOT`, `TATAELXSI`, `CROMPTON`) showing LTP, sparkline, `SUPPORT 1 ZONE`, `RESISTANCE 1`, `RISK %`, and `R:R`.
- **Interactive Order-Block Modal:** Click any spline, tile, or hero card to open a floating `lightweight-charts` overlay with **stepped intraday price action** (`STEP` / `OHLC` toggle, `5m` / `15m`), shaded **Demand/Supply Order-Block bands** locked via Canvas overlay, dotted **VWAP** line + status pill, volume histogram, and telemetry (`OI`, `CHG`, `CONV`, `PACK`).
- **Collapsible AI Analyst Drawer (5Y NSE MCP):** Right-edge drawer for 5-year historical CAGR, volume percentile, delivery conviction, and seasonal win-rate analysis (uses external `NSE_MCP_URL` when set, otherwise built-in local 5Y engine).

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Frontend (Next.js 15 / React 19 / TS)"]
    L["Landing & Auth\n(/)"]
    D["Live F&O Dashboard\n(/dashboard)"]
    A["Advance Mode Terminal\n(212 F&O Order-Blocks)"]
  end

  subgraph Backend["Backend (FastAPI + Uvicorn)"]
    WS["/ws/market\n(orjson binary stream)"]
    REST["/api/instruments*\n/api/snapshot\n/health"]
    ADV["/api/advance/*\n(universe, breadth-flow,\norder-blocks, analyst)"]
    Q["Quant Engine\n(PCR, Greeks, VWAP, ML)"]
    E["Advance Engine\n(212-stock Flow, OB, 5Y)"]
  end

  subgraph Optional["Optional External Services"]
    R["Redis Cache"]
    B["DhanHQ / Fyers / Zerodha"]
    M["NSE MCP Server"]
    S["Supabase Auth"]
  end

  L --> S
  D -- "WebSocket" --> WS
  D -- "REST" --> REST
  A -- "REST (5s poll + fallback)" --> ADV
  WS --> Q
  REST --> Q
  ADV --> E
  Q -.-> R
  Q -.-> B
  E -.-> M
```

---

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | Next.js `^15.1.3`, React `^19.0.0`, TypeScript `5.7`, Tailwind CSS `^3.4.17`, Framer Motion `^10.12.6`, `lightweight-charts` `^4.2.2`, `react-joyride`, `@supabase/ssr` |
| **3D & Motion** | Native WebGL fragment shader light field, GPU `preserve-3d` glass cards, custom single-instance inertial scroll provider, Framer Motion `useScroll` / `useSpring` / `layoutId` |
| **Backend** | FastAPI `0.115.6`, Uvicorn `0.34.0`, Pydantic v2, `orjson`, NumPy, Pandas, SciPy, scikit-learn, XGBoost, `py_vollib`, `httpx`, `websockets` |
| **Cache / Auth / Data** | Redis (optional), Supabase (auth), Mock feed (default) or live broker adapter (DhanHQ / Fyers / Zerodha), optional NSE MCP endpoint |

---

## Quick Start (Windows PowerShell)

### Prerequisites
- **Python 3.12** (recommended — Python 3.14 can break scientific wheels)
- **Node.js 18+** & `npm`
- Redis is **optional** (the app runs smoothly without it)

### 1. First-Time Setup

**Backend:**
```powershell
cd C:\Users\nitin\Downloads\amoghsi\backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

**Frontend:**
```powershell
cd C:\Users\nitin\Downloads\amoghsi\frontend
if (-not (Test-Path .env.local)) { Copy-Item .env.local.example .env.local }
npm install
```

### 2. Run the App

**Terminal 1 — Backend (port `8000`):**
```powershell
cd C:\Users\nitin\Downloads\amoghsi\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
*(Using `python.exe -m uvicorn` works even if the `.venv` folder was moved or renamed.)*

**Terminal 2 — Frontend (port `3000`):**
```powershell
cd C:\Users\nitin\Downloads\amoghsi\frontend
npm run dev
```

### 3. Open & Verify
- **App:** http://localhost:3000
- **Dashboard:** http://localhost:3000/dashboard
- **Backend Health:** http://127.0.0.1:8000/health
- **Advance Universe Check:** http://127.0.0.1:8000/api/advance/universe

---

## Environment Variables

### `backend/.env`
```env
BROKER=mock
UNDERLYING=NIFTY
MIN_RR_RATIO=2.0
CONFIDENCE_THRESHOLD=0.55
BROADCAST_HZ=8.0
CORS_ORIGINS=["http://localhost:3000"]
HOST=0.0.0.0
PORT=8000

# Optional Redis cache
REDIS_URL=redis://localhost:6379/0

# Optional live broker (example: DhanHQ)
# BROKER=dhan
# BROKER_CLIENT_ID=your_client_id
# BROKER_ACCESS_TOKEN=your_access_token
# BROKER_WS_URL=wss://api-feed.dhan.co

# Optional external NSE MCP server for 5Y AI Analyst
# NSE_MCP_URL=http://localhost:9000/mcp/analyze
```

### `frontend/.env.local`
```env
NEXT_PUBLIC_WS_URL=ws://localhost:8000/ws/market
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
```

---

## API & WebSocket Reference

### Core Market API
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Service status, active symbol, spot, subscriber count, broker mode |
| `GET` | `/api/instruments?q=` | Searchable F&O instrument catalog |
| `GET` | `/api/instruments/all` | Full list of core searchable symbols |
| `POST` | `/api/instruments/select` | Switch active underlying (`{ "symbol": "RELIANCE" }`) |
| `GET` | `/api/snapshot` | Latest spot, candles, enriched option chain, metrics, and prediction |
| `WS` | `/ws/market` | Low-latency binary (`orjson`) stream of ticks, candles, chain, and signals |

### Advance Mode API (`/api/advance`)
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/advance/universe` | All **212 unique NSE F&O stocks** with sector, lot size, and weight |
| `GET` | `/api/advance/breadth-flow` | Breadth counters, gap rate, Sankey graph, Top 20/20, and enriched 212-stock terminal rows |
| `GET` | `/api/advance/stock/{symbol}/order-blocks?interval=5m&bars=96` | Intraday OHLCV, VWAP series, Demand/Supply Order Blocks, and telemetry (`symbol` URL-encoded for `&` names like `M%26M`) |
| `POST` | `/api/advance/analyst/chat` | 5-year historical & volume analyst (`{ "message": "...", "symbol": "RELIANCE" }`) |

---

## Trading Glossary (Screen Guide)

| Label | Meaning |
|-------|---------|
| **BUY / ENTRY** | Price zone to initiate a position (option BUY) |
| **STOP LOSS (EXIT)** | Exit / cut level to cap downside before loss expands |
| **TARGET 1 / 2 / 3** | Levels to book partial or full profit |
| **BUY CE** | Buy Call option — profits when the market moves **UP** |
| **BUY PE** | Buy Put option — profits when the market moves **DOWN** |
| **DEMAND OB / SUPPLY OB** | Institutional pullback buy (green) / sell (red) Order-Block zones |
| **Confidence %** | Model self-score (`0–100%`) indicating setup alignment — **not a guarantee** |
| **R:R** | Risk-to-Reward ratio (default signal filter rejects setups below **`1:2`**) |

---

## Efficiency, Performance & Accuracy

### 1. Frontend Rendering & Scroll Efficiency
- **Zero-blur ambient lighting:** Replaced heavy full-screen `filter: blur(80–120px)` layers with pure CSS multi-stop `radial-gradient(...)` surfaces to eliminate GPU frame drops during scroll.
- **Tuned glassmorphism:** Capped `backdrop-filter` to `12px–14px` with `transform: translateZ(0)` and `contain: layout paint` so scrolling cards stay on dedicated compositor layers.
- **Zero native scroll conflict:** Removed `scroll-behavior: smooth` from `html`/`body` and used `overflow-x: clip` instead of `overflow-x: hidden`.
- **Single-instance inertial scrolling:** `SmoothScrollProvider` enforces one global RAF loop (`lerp: 0.15`, `wheelMultiplier: 1.4`, full unmount cleanup) with automatic bypass for modals, tables, drawers, touch devices, and `prefers-reduced-motion`.
- **Zero-rerender motion:** Pointer-reactive 3D tilt, specular sheen, and ambient parallax use Framer Motion `MotionValue` + `useSpring` (`{ stiffness: 180, damping: 28, restDelta: 0.001 }`) and passive listeners — zero React re-renders per mouse/scroll frame.
- **Code splitting:** Heavy 3D and ambient layers (`HeroScene3D`, `LiveBlueAmbientBg`) are lazy-loaded via `next/dynamic(..., { ssr: false })`.
- **Theme efficiency:** `LiveChartComponent` switches Dark/Light palettes via `chart.applyOptions(...)` without tearing down or recreating the chart instance.
- **Accessibility & polish:** `<MotionConfig reducedMotion="user">`, `tabular-nums` on every numeric readout, `overscroll-behavior: contain` on scrollable modals/drawers/tables, `focus-visible` rings, skip link, and `translate="no"` on brand tokens.

### 2. Backend & Streaming Efficiency
- **Binary WebSocket serialization:** Frames are encoded with `orjson` bytes for minimal CPU and bandwidth overhead.
- **Broadcast rate limiting:** Analytics fan-out is throttled by `BROADCAST_HZ` (default `8 Hz`) to keep the browser render loop responsive.
- **Vectorized calculations:** Breadth, Order-Block impulse detection, VWAP, and chain metrics run over NumPy arrays (`O(n)` over 212 F&O stocks).
- **Graceful degradation:** Works seamlessly without Redis, falls back cleanly when an external `NSE_MCP_URL` is unset, and provides labeled offline preview data if the API is temporarily unreachable.

### 3. Signal Accuracy (Honest Breakdown)
| Metric / Mode | Reality |
|---------------|---------|
| **Default Mode (`BROKER=mock`)** | Uses deterministic/synthetic live ticks for UI testing, demos, and learning — **not real backtested P&L** |
| **Confidence Score** | Weighted alignment indicator (`55%+` default threshold), **never a win-rate guarantee** |
| **Risk Gate** | Enforces minimum **`1:2` Risk:Reward** on Target 1; weak setups are marked `DISCARD` with a reason |
| **Real Expectations** | Connect live broker data, log out-of-sample signals, and paper-trade at least 100 trades to measure actual win rate and expectancy |

---

## Project Structure

```text
amoghsi/
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI app, CORS, /ws/market, REST routes
│   │   ├── config.py                    # Env-driven Settings (Pydantic)
│   │   ├── instruments.py               # Core searchable instrument catalog
│   │   ├── data/data_stream.py          # Mock / broker ingest + optional Redis
│   │   ├── models/schemas.py            # Shared Pydantic models
│   │   ├── quant/quant_engine.py        # PCR, Max Pain, Greeks, ML score, levels
│   │   └── advance/                     # Isolated 212-stock Advance Mode package
│   │       ├── __init__.py
│   │       ├── universe.py              # 212 unique NSE F&O stocks
│   │       ├── engine.py                # Breadth, Sankey, Order Blocks, 5Y MCP analyst
│   │       └── router.py                # /api/advance/* routes
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx               # Fonts (Inter, JetBrains Mono), SmoothScrollProvider
│   │   │   ├── globals.css              # Design tokens, glass surfaces, Light Mode overrides
│   │   │   ├── page.tsx                 # Pre-login landing page + 3D hero + scroll parallax
│   │   │   └── dashboard/page.tsx       # Authenticated dashboard route
│   │   ├── components/
│   │   │   ├── Dashboard.tsx            # Core post-login F&O desk
│   │   │   ├── AuthForm.tsx             # Supabase Register / Login card
│   │   │   ├── SymbolSearch.tsx         # Debounced instrument search
│   │   │   ├── LiveTradePlan.tsx        # Entry / SL / Target & option leg card
│   │   │   ├── LiveChartComponent.tsx   # lightweight-charts candlestick + overlays
│   │   │   ├── OptionChainTable.tsx     # Option chain table + depth sparklines
│   │   │   ├── SignalFeed.tsx           # Ranked signal list + progress bars
│   │   │   ├── OnboardingTour.tsx       # Guided react-joyride tour
│   │   │   ├── AdvanceMode.tsx          # 212-stock Order-Block Terminal shell
│   │   │   ├── advance/
│   │   │   │   ├── TerminalTopBar.tsx
│   │   │   │   ├── FlowSpineTreemap.tsx
│   │   │   │   ├── OrderBlockChartModal.tsx
│   │   │   │   └── AiAnalystDrawer.tsx
│   │   │   ├── ambient/
│   │   │   │   └── LiveBlueAmbientBg.tsx
│   │   │   ├── motion/
│   │   │   │   ├── MotionPrimitives.tsx
│   │   │   │   └── SmoothScrollProvider.tsx
│   │   │   └── three/
│   │   │       └── HeroScene3D.tsx
│   │   ├── hooks/useMarketWebSocket.ts  # Binary WS client with auto-reconnect
│   │   ├── lib/
│   │   │   ├── advance/{api.ts,terminal.ts}
│   │   │   └── supabase/{client.ts,middleware.ts}
│   │   ├── types/{market.ts,advance.ts}
│   │   └── middleware.ts                # /dashboard cookie gate
│   ├── package.json
│   └── tailwind.config.ts
├── PRD.md
└── README.md
```

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| `Fatal error in launcher: Unable to create process...` when running `uvicorn.exe` | Folder was moved/renamed after creating `.venv`. Run `.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000` (or recreate `.venv`). |
| `RECONNECTING` badge on `/dashboard` | Confirm backend is running on port `8000` and `NEXT_PUBLIC_WS_URL` in `frontend/.env.local` matches. |
| `Redis unavailable` warning on backend startup | Safe to ignore — Redis is optional and the server runs without cache. |
| `TypeError: Failed to fetch` on Login/Register | Check that your Supabase project in `frontend/.env.local` is **Active** (not paused) and reachable from your network. For local UI testing only, set the dev cookie in browser DevTools Console: `document.cookie = "custom_auth=1; path=/; max-age=86400"; location.href = "/dashboard";` |
| `pip install` fails on Python 3.14 | Create the venv with **Python 3.12**: `py -3.12 -m venv .venv`. |
| Port `8000` already in use | Run backend on `--port 8001` and update `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL`. |

---

## Build & Typecheck

```powershell
cd C:\Users\nitin\Downloads\amoghsi\frontend
npx tsc --noEmit
npm run build
```

Stop running servers anytime with **`Ctrl + C`** in each terminal.
#   A m o g h - s i  
 # Amogh-si
