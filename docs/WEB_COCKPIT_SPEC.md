# Quant Bias Engine — Desktop Web Cockpit (React) Design & Engineering Specification

> **For Frontend Engineers, UI/UX Designers, and AI Coding Agents**:
> This document is the single source of truth for building a flagship desktop/responsive **React Web Cockpit** (`web_client/`) to replace the temporary single-file HTML panel on `:18080` / `:18081`. All backend APIs are already live, CORS-enabled, and production-tested.

---

## 1. Design Manifesto — "Apple macOS Dark HIG × Linear Craft"

### Explicit Anti-Patterns (STRICTLY FORBIDDEN)
- **ZERO Emojis** anywhere in the UI (no `🤖`, `📈`, `⚡`, `🔔`, `🛡️`, `🚀`). Use crisp `1.5px` stroke vector icons (`lucide-react`) exclusively.
- **ZERO Neon / Rainbow AI Slop** (no glowing cyan/purple drop-shadows, no radial aurora background blobs, no heavy multi-color gradients).
- **NO Single-Page Infinite Card Dump**: Use a proper desktop left-sidebar navigation layout with dedicated focused views and generous whitespace.

### Visual Tokens (Apple macOS Sonoma / iOS 18 Dark HIG)
- **Surfaces**:
  - App Canvas: `#000000` (or `#09090B`)
  - Sidebar Rail: `#111113` with `1px` right hairline `rgba(255, 255, 255, 0.08)`
  - Elevated Card Surface: `#1C1C1E` with `0.5px` border `rgba(255, 255, 255, 0.08)`
  - Inset Grouped / Input Surface: `#141416` / `#2C2C2E`
  - Translucent Topbar / Modal: `rgba(20, 20, 22, 0.78)` + `backdrop-filter: saturate(180%) blur(24px)`
- **Typography**:
  - UI Sans: `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "PingFang SC", sans-serif`
  - Numeric / Financial Data: `"SF Mono", "JetBrains Mono", ui-monospace` with **`tabular-nums`** everywhere (zero layout shift on live price ticks).
- **Semantic System Colors**:
  - Profit / LONG: `#30D158` (Apple System Green)
  - Loss / SHORT / Destructive: `#FF453A` (Apple System Red)
  - Primary / AUTO / Active Indicator: `#0A84FF` (Apple System Blue)
  - SCALP Mode Accent: `#5E5CE6` (Apple System Indigo)
  - Warning / Throttled: `#FF9F0A` (Apple System Orange)
  - Text Primary `#FFFFFF` | Secondary `rgba(235, 235, 245, 0.62)` | Tertiary `rgba(235, 235, 245, 0.34)`
- **Interaction & Motion Craft**:
  - Framer Motion `layoutId` spring indicator on sidebar active item and segmented controls (`LONG | 观望 | SHORT | 自动`).
  - `⌘K` / `Ctrl+K` Command Palette for instant pair switching, mode toggling, or refreshing AI briefing.
  - Hold-to-confirm or Slide-to-confirm dialog for destructive `Force Exit` actions.

---

## 2. Tech Stack & Mandatory License Redline

> **LICENSE REDLINE**: Strictly **NO GPL / AGPL / SSPL** dependencies. Every direct and transitive dependency must be **MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / Zlib / MPL-2.0**. Include an automated `npm run audit:licenses` script (mirroring `mobile_app/scripts/check-licenses.mjs`).

### Required Stack
- **Core**: `React 18+`, `TypeScript 5+`, `Vite 5+` (MIT)
- **Styling & Primitives**: `Tailwind CSS 3.4+` (MIT), `@radix-ui/*` / `shadcn/ui` (MIT)
- **Motion & Icons**: `framer-motion` (MIT), `lucide-react` (ISC)
- **Charts**: `lightweight-charts` (`Apache-2.0`) for K-Line & Equity Curve, plus optional `recharts` (MIT) for per-pair bar/distribution charts
- **Markdown**: `react-markdown` (MIT) for DeepSeek AI Briefing

---

## 3. Desktop Layout & 5 Dedicated Views

```text
┌───────────────────┬──────────────────────────────────────────────────────┐
│  Quant Bias       │  Top Bar: Live Status · Latency · ⌘K · Token · Sync  │
│  ───────────────  ├──────────────────────────────────────────────────────┤
│  ● 总览 Overview  │                                                      │
│  ● 看盘 Terminal  │                                                      │
│  ● 控盘 Matrix    │              Active View Workspace                   │
│  ● 复盘 Analytics │         (Clean, breathable, 0 clutter)               │
│  ● 研报 AI & Alert│                                                      │
│                   │                                                      │
│  ───────────────  │                                                      │
│  V39b · RUNNING   │                                                      │
└───────────────────┴──────────────────────────────────────────────────────┘
```

### View 1 · 总览 (`Overview`)
- **Hero Equity Strip**: Live Total Equity (`USDT`), Net PnL (`+U / +%`), Realized PnL, Unrealized PnL, V24a Drawdown Throttle Badge (`全速 1.0x` / `回撤减速 0.6x`), and sleek Portfolio Exposure Bar (`Used / Max Layers`).
- **Mini Equity Sparkline**: Quick visual trend of recent realized equity.
- **Active Positions Table / Cards**: Pair, Direction badge, Entry vs Live Price, Margin & Nominal Size, Visual `[SL ← Entry → Now → BE]` Risk Bar, Chinese Entry Tag (`4H 共振空` / `破位先遣空` / `短线极值空`), Click-to-Chart, and safe `市价平仓` confirmation modal.

### View 2 · 看盘 (`Terminal`)
- **Full-Height TradingView Lightweight Charts Canvas** (`70vh+`):
  - Pair switcher (`BTC / ETH / SOL / XAU / MSTR / QQQ`) + Timeframe segmented control (`15m / 1H / 4H / 1D`).
  - Overlays: `Log-EMA20` (`#0A84FF`), `Log-EMA52` (`#5E5CE6`), live horizontal price lines (`入场价`, `交易所硬止损 SL`, `保本线 BE`), and historical open/close arrow markers.
- **Right Inspector Drawer (320px)**: Live position metrics for the active pair + quick `LONG / 观望 / SHORT / 自动` & `SWING / SCALP` override + 1D Log-Scale Wave targets (`A → B → C`, `T1 / T2 / T3`, invalidation `C`).

### View 3 · 控盘 (`Control Matrix`)
- **Global Layer Cap Bar**: Stepper (`1.0 ~ 10.0 层`) with real-time total exposure preview.
- **6-Pair Matrix Grid (2 or 3 columns)**:
  - Apple-style segmented control for **`做多 | 观望 | 做空 | 自动`** and **`长线 SWING | 短线 SCALP`**.
  - Expandable Risk Settings popover/drawer: `initial_layers`, `add_layers`, `max_layers`, optional `manual_sl` (wide major-low SL anchor), and `note`.
  - Embedded 1D Elliott Wave status badge & invalidation indicator.

### View 4 · 复盘 (`Analytics & Ledger`)
- **KPI Summary Bar**: Total Closed Trades, Win Rate %, Profit Factor, Realized Net PnL, Best/Worst Trade.
- **Dual Charts**:
  1. Interactive **Cumulative Equity Curve** (Area Chart from `100 USDT`).
  2. **Per-Pair PnL Breakdown** horizontal bar chart (`BTC / ETH / SOL / XAU / MSTR`).
- **Filterable & Sortable Historical Orders Ledger**:
  - Filter by pair, direction (`多 / 空`), and win/loss.
  - **Localized Chinese Exit Reasons** (`交易所硬止损`, `移动追踪止盈`, `BTC 龙头联动止损`, `手动市价平仓`, `4H 趋势翻转离场`, `短线回归 EMA20 止盈`, etc.).
  - Clicking any row opens that pair in `Terminal` view for visual review.

### View 5 · 研报与警报 (`AI Copilot & Alerts`)
- **Left Pane — DeepSeek Multi-Timeframe Cross-Validation Copilot**: Clean rendered Markdown report, model & timestamp metadata, 1-click force refresh button (`?force=1`).
- **Right Pane — QQ Mail 24h Price Alerts Manager**: Full CRUD over `alerts.json` (add `<= / >=` alert, reset triggered alert, delete alert, 1-click `发送测试邮件`).

---

## 4. Live Backend API Contract (Already Deployed on `:18080` & `:18081`)

All endpoints below support **CORS (`*`)** and require header `X-Token: <BIAS_PANEL_TOKEN>` (except `/api/v1/*`, which transparently proxies Basic Auth to Freqtrade).

| Method & Endpoint | Purpose |
| :--- | :--- |
| `GET /api/live_portfolio` | Live bot status, equity, realized/unrealized PnL, used layers, V24a throttle state, and `open_trades[]` |
| `GET /api/candles?pair=BTC/USDT:USDT&timeframe=15m&limit=200` | Live Gate.io OHLC candles + `Log-EMA20` / `Log-EMA52` + active `open_trade` + historical `markers[]` |
| `GET /api/history` | Closed trades ledger, cumulative `equity_curve[]`, `stats` (win rate, PF, `pair_pnl`) |
| `GET /api/bias` & `POST /api/bias` | Read/update global layer cap and per-pair `{bias, mode, initial_layers, add_layers, max_layers, manual_sl, note}` |
| `GET /api/waves[?force=1]` | 1D Log-Scale Elliott Wave targets (`A/B/C`, `t1/t2/t3`, `invalid`, `invalidated`) |
| `GET /api/ai_brief[?force=1]` | DeepSeek read-only multi-timeframe markdown briefing |
| `GET /api/alerts` & `POST /api/alerts` | Read/replace 24h price alert rules in `alerts.json` |
| `POST /api/alerts/test` | Trigger a live QQ Mail SMTP connectivity test email |
| `POST /api/forceexit` | Market close an open trade (`{"tradeid": 28}`) |
| `ANY /api/v1/*` | Transparent reverse proxy to internal `freqtrade:8080` REST API |

---

## 5. Build, Integration & PR Guidelines

1. Place all source code under `web_client/` in a feature branch (e.g., `feat/web-cockpit-react`).
2. Vite config should build static assets cleanly into `web_client/dist/` (relative paths, SPA history fallback supported by `bias_panel/server.py`).
3. Include a `Demo Mode` fallback (or connect to local `http://127.0.0.1:18080` via Vite dev proxy) so reviewers can preview without live keys.
4. Run `npm run build` and `npm run audit:licenses` before opening a PR, and attach desktop (`1440×900`) + mobile screenshots of the 5 views in the PR description.


---

[📡 free trading signals — daily picks](https://194-242-56-10.sslip.io/m/gh)
