# PRD — AetherFO Advance Mode (Ralph Loop)

> **Strict Rule:** Do **not** edit any existing files except:
> 1. `frontend/src/components/Dashboard.tsx` — adding the top-right **Advance Mode** toggle button and rendering `<AdvanceMode />` when ON (keeping the existing UI and logic 100% untouched when OFF).
> 2. `backend/app/main.py` — registering the new Advance Mode backend router (`app.include_router(advance_router)`).
>
> All other code lives in **new, isolated files**.

---

## 1. Existing Project Analysis Summary

| Layer | Stack & Key Files | Current Behavior |
|-------|-------------------|------------------|
| **Frontend** | Next.js 15 (`^15.1.3`), React 19, TypeScript 5.7, Tailwind CSS 3.4 | `src/components/Dashboard.tsx` connects to `useMarketWebSocket()` and displays single-symbol `LiveTradePlan`, `LiveChartComponent` (`lightweight-charts` v4.2.3), `OptionChainTable`, `MetricsPanel`, and `SignalFeed`. |
| **Auth / Routing** | Next.js middleware + Supabase SSR | `src/middleware.ts` protects `/dashboard/*`; `src/app/dashboard/page.tsx` renders `<OnboardingTour><Dashboard /></OnboardingTour>`. |
| **Charts Installed** | `lightweight-charts` v4.2.3 (installed) | `echarts` and `lucide-react` are **not** currently in `frontend/package.json`. To obey the Strict Rule (no editing `package.json`), ECharts 5 is loaded dynamically at runtime with an interactive inline SVG Sankey fallback if offline. |
| **Backend** | FastAPI 0.115.6, Uvicorn, Pydantic v2, NumPy, Pandas, SciPy, scikit-learn, XGBoost, httpx, orjson | `backend/app/main.py` exposes `/health`, `/api/instruments`, `/api/instruments/all`, `/api/instruments/select`, `/api/snapshot`, and `/ws/market`. Currently tracks 25 instruments in `backend/app/instruments.py` with a mock/DhanHQ adapter. |
| **Theme** | `document.documentElement` toggles `dark` / `light` classes | `AdvanceMode` enforces its own isolated `#05080f` dark canvas regardless of the host theme state. |

### Architecture Overview

```mermaid
flowchart LR
  subgraph Existing["Existing App (100% Untouched when OFF)"]
    D["Dashboard.tsx\n(top-right Advance Mode toggle)"]
    M["backend/app/main.py\n(register advance_router)"]
  end

  subgraph Frontend["New Isolated Frontend (AdvanceMode ON)"]
    AM["AdvanceMode.tsx"]
    MB["MarketBreadthBar.tsx\n(212 F&O + Bullish/Bearish)"]
    SK["SankeyMoneyFlow.tsx\n(ECharts + SVG fallback)"]
    SP["StockSplitPanels.tsx\n(Top 20 Bullish / Bearish, Top 3 highlighted)"]
    OB["OrderBlockChartModal.tsx\n(lightweight-charts + Demand/Supply OB zones)"]
    AI["AiAnalystDrawer.tsx\n(Collapsible NSE MCP 5Y Analyst)"]
  end

  subgraph Backend["New Isolated Backend (backend/app/advance/)"]
    R["router.py\n(/api/advance/*)"]
    U["universe.py\n(212 F&O NSE Stocks)"]
    E["engine.py\n(Money Flow + OB Detector + 5Y MCP Service)"]
  end

  D -- "ON" --> AM
  AM --> MB
  AM --> SK
  AM --> SP
  AM --> OB
  AM --> AI
  AM -- "GET /api/advance/breadth-flow" --> R
  OB -- "GET /api/advance/stock/{sym}/order-blocks" --> R
  AI -- "POST /api/advance/analyst/chat" --> R
  M --> R
  R --> E
  E --> U
```

---

## 2. Ralph Loop Phases

Each phase is scoped to be independently verifiable and safe to iterate in Ralph Loop.

### Phase 0 — Repository Audit & Isolation Contract
- [x] Inspect frontend (`package.json`, `Dashboard.tsx`, `LiveChartComponent.tsx`, `useMarketWebSocket.ts`, `types/market.ts`, `tailwind.config.ts`).
- [x] Inspect backend (`requirements.txt`, `main.py`, `instruments.py`, `config.py`, `schemas.py`, `data_stream.py`, `quant_engine.py`).
- [x] Confirm installed frontend dependencies (`lightweight-charts@4.2.3` available; `echarts` not installed).
- [x] Lock Strict Rule allowlist: `frontend/src/components/Dashboard.tsx` and `backend/app/main.py` only.

**Acceptance Criteria:** Clear map of existing architecture with zero unintended file edits.

---

### Phase 1 — Backend F&O Universe & Advance Mode Engine (`backend/app/advance/`)
**Files (all new):**
- `backend/app/advance/__init__.py`
- `backend/app/advance/universe.py` — 212 unique NSE F&O stocks with symbol, name, sector, base LTP, lot size, and institutional liquidity weight.
- `backend/app/advance/engine.py` —
  - Market breadth calculation (212 scanned, bullish/bearish/neutral split, net institutional flow ₹ Cr, A/D ratio).
  - Sankey graph builder (`Institutional Flow` → `Bullish Inflow` / `Bearish Outflow` → Sectors → Top Stocks).
  - Top 20 Bullish & Top 20 Bearish ranking with Top 3 setups flagged (`is_top_setup: true`, `rank: 1..3`, setup label, conviction score, OB status).
  - Intraday candlestick + Order Block detection algorithm (identifies displacement impulses, tags Bullish Demand Zones and Bearish Supply Zones with price bounds, timestamps, strength, volume ratio, and mitigation status).
  - 5-year NSE MCP Analyst service (calls optional `NSE_MCP_URL` via `httpx` when configured; otherwise computes realistic 5-year historical return, volatility, volume spike, seasonal win-rate, and institutional context metrics).
- `backend/app/advance/router.py` — FastAPI router under `/api/advance`:
  - `GET /api/advance/universe`
  - `GET /api/advance/breadth-flow`
  - `GET /api/advance/stock/{symbol}/order-blocks?interval=5m&bars=96`
  - `POST /api/advance/analyst/chat`

**Minimal existing edit:**
- `backend/app/main.py` — import and register `advance_router`.

- [x] Implement `universe.py` (212 unique symbols).
- [x] Implement `engine.py` (breadth, Sankey, Top 20/Top 3, Order Blocks, 5Y MCP analyst).
- [x] Implement `router.py`.
- [x] Register `advance_router` in `backend/app/main.py`.
- [ ] **Ralph Loop Verify:** Start backend and probe all 4 endpoints return HTTP 200 with valid JSON (`total_scanned == 212`, `len(top_bullish) == 20`, `len(top_bearish) == 20`).

```powershell
cd backend
.\.venv\Scripts\python.exe -c "from app.advance.universe import FO_UNIVERSE; print(len(FO_UNIVERSE), len({s.symbol for s in FO_UNIVERSE}))"
.\.venv\Scripts\python.exe -c "from app.advance.engine import get_breadth_flow_snapshot; s = get_breadth_flow_snapshot(); print(s['breadth'], len(s['top_bullish']), len(s['top_bearish']), len(s['sankey']['nodes']), len(s['sankey']['links']))"
.\.venv\Scripts\python.exe -c "from app.main import app; print([r.path for r in app.routes if '/api/advance' in r.path])"
```

---

### Phase 2 — Frontend Types, API Client & Dynamic ECharts Loader
**Files (all new):**
- `frontend/src/types/advance.ts` — Strong TypeScript contracts for breadth, stocks, Sankey nodes/links, order block zones/candles, and AI analyst messages/metrics.
- `frontend/src/lib/advance/api.ts` — Typed fetch wrappers for `/api/advance/*` with graceful offline fallback builder (clearly flagged as `source: "fallback"` if backend is unreachable).
- `frontend/src/lib/advance/loadECharts.ts` — Runtime CDN loader for `echarts@5` (`window.echarts`) with typed minimal surface so `frontend/package.json` remains untouched.

- [x] Create `types/advance.ts`.
- [x] Create `lib/advance/api.ts`.
- [x] Create `lib/advance/loadECharts.ts`.
- [ ] **Ralph Loop Verify:** Run `npx tsc --noEmit` in `frontend/` and ensure zero TypeScript errors.

---

### Phase 3 — Top Market Breadth Bar & Center Sankey Money-Flow (ECharts)
**Files (all new):**
- `frontend/src/components/advance/MarketBreadthBar.tsx` — Displays `212 F&O` scanned, live Bullish vs. Bearish split count & progress bar, neutral count, net institutional flow (₹ Cr), A/D ratio, live/fallback status badge, manual refresh button, and top-right **Advance Mode** exit toggle.
- `frontend/src/components/advance/SankeyMoneyFlow.tsx` — Centerpiece dark-themed ECharts Sankey diagram visualizing institutional capital splitting into Bullish (green) and Bearish (red) sectors & top stocks, with interactive tooltips, click-to-open Order Block Chart, and automatic interactive SVG Sankey fallback if CDN is unavailable.

- [x] Build `MarketBreadthBar.tsx`.
- [x] Build `SankeyMoneyFlow.tsx`.
- [ ] **Ralph Loop Verify:** Confirm ECharts renders crisp bezier flows on desktop and mobile widths, resizes cleanly via `ResizeObserver`, and clicking a stock node opens the chart modal.

---

### Phase 4 — Top 20 Bullish & Top 20 Bearish Split View
**Files (all new):**
- `frontend/src/components/advance/StockSplitPanels.tsx` — Side-by-side dark panels listing Top 20 Bullish (buying) and Top 20 Bearish (selling) F&O stocks with percentage change badges, institutional flow (₹ Cr), volume multiple, OB proximity badge, search filter, `Top 3 Focus` toggle, and prominent highlighting for the **Top 3 setups** on each side.

- [x] Build `StockSplitPanels.tsx`.
- [ ] **Ralph Loop Verify:** Exactly 20 cards per side when unfiltered, Top 3 cards visually highlighted with rank badges (`#1`, `#2`, `#3`) and conviction bars, every card keyboard-accessible and clickable.

---

### Phase 5 — Interactive Stock Cards → Intraday Order-Block Chart
**Files (all new):**
- `frontend/src/components/advance/OrderBlockChartModal.tsx` — Modal powered by the installed `lightweight-charts` v4.2.3 displaying intraday OHLCV candlesticks, volume histogram, and a synchronized HTML5 Canvas overlay drawing **Order Block pullback zones**:
  - **Green Demand Zones** for bullish setups.
  - **Red Supply Zones** for bearish setups.
  - Supports `5m` / `15m` timeframe switching, pan/zoom resync, zone legend cards (price range, strength, volume ratio, mitigated state), "Ask AI Analyst" shortcut button, and ESC/backdrop close.

- [x] Build `OrderBlockChartModal.tsx`.
- [ ] **Ralph Loop Verify:** Panning/zooming the candlestick chart keeps green/red Order Block rectangles locked tightly to their exact candle timestamps and price levels.

---

### Phase 6 — Collapsible AI Analyst Drawer (NSE MCP 5-Year Analysis)
**Files (all new):**
- `frontend/src/components/advance/AiAnalystDrawer.tsx` — Compact floating right-edge button (`AI Analyst`) that toggles a non-intrusive slide-over chat drawer for NSE MCP 5-year historical data & volume analysis, featuring symbol context dropdown, quick prompt chips, structured 5Y metric cards, and source badge (`NSE MCP` vs `5Y Local Engine`).

- [x] Build `AiAnalystDrawer.tsx`.
- [ ] **Ralph Loop Verify:** Closed by default so the main screen stays uncluttered; opens cleanly on click; sends chat requests to `POST /api/advance/analyst/chat`; renders metric cards without overlapping modals.

---

### Phase 7 — Isolated `AdvanceMode` Dashboard & `Dashboard.tsx` Toggle
**Files:**
- `frontend/src/components/AdvanceMode.tsx` (new) — Complete isolated dark-themed shell assembling Breadth Bar, Sankey Money-Flow, Top 20/20 Split View, Order-Block Chart Modal, and AI Analyst Drawer with 5-second live polling (pauseable).
- `frontend/src/components/Dashboard.tsx` (minimal edit) — Adds top-right **Advance Mode** toggle button and returns `<AdvanceMode onExit={() => setAdvanceMode(false)} />` when ON; 100% untouched UI/logic when OFF.

- [x] Build `AdvanceMode.tsx`.
- [x] Add top-right **Advance Mode** toggle to `Dashboard.tsx`.
- [ ] **Ralph Loop Verify:**
  1. Load `/dashboard` with Advance Mode OFF — verify 100% existing UI, light/dark toggle, WebSocket live updates, search, chart, option chain, signals work identically.
  2. Click **Advance Mode** in top-right — verify isolated dark dashboard renders immediately.
  3. Run `npm run build` and `npx tsc --noEmit` in `frontend/`.
  4. Verify `git diff --stat` shows **only** `frontend/src/components/Dashboard.tsx` and `backend/app/main.py` modified among existing files.

---

## 3. Future Ralph Loop Enhancements (Backlog)
- [ ] Wire live broker OHLCV / NSE Bhavcopy / DhanHQ market-wide scan feed into `backend/app/advance/engine.py` (replace seeded live ticks with real-time 212-stock stream).
- [ ] Add WebSocket endpoint `/ws/advance/flow` to push sub-second breadth & Sankey deltas instead of 5s REST polling.
- [ ] Connect real NSE MCP server by setting `NSE_MCP_URL` in `backend/.env`.
- [ ] Optionally install `echarts` directly in `frontend/package.json` if zero-CDN air-gapped deployment is required.
- [ ] Add unit tests (`backend/tests/test_advance.py`) covering Order Block detection edge cases and 212-stock ranking invariants.
- [ ] Persist user watchlists / pinned Top 3 setups in Supabase or localStorage.
