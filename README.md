> 🚀 **free trading signals — daily picks** — [start here](https://194-242-56-10.sslip.io/m/gh)

# Quant Bias Engine (Human-in-the-Loop Multi-Timeframe Quantitative Trading and Research System)

A financial quantitative research and live execution system built on **Freqtrade + Gate.io perpetual contracts**. It uses a **Human-in-the-Loop** model (humans set the high-level direction; the machine executes across multiple timeframes) and a **dual-regime adaptive** architecture (trend-following long positions + all-weather range-bound sideways trading).

## Core Architecture

```text
[人工宏观/大周期方向判断] -> (:18081 大方向与层数控制台) -> user_data/bias.json
                                                               │
                                                               ▼
[Freqtrade 策略引擎 (:18080 FreqUI)] ── 监控 BTC / ETH / 黄金(XAU) ── 全局组合总仓位 <= 10 层
  ├── 引擎 1（主趋势长线）：15m 精准入场 + 4H 横盘筹码箱体 / EMA20&52 / MACD / 斐波那契多重共振 + 4H 结构移动止损
  └── 引擎 2（全天候箱体）：1H ADX < 22 + 15m CHOP > 55 + 触边共识箱体 -> 0.3 层宽止损快止盈高抛低吸
```

## Position "Layer" Definition

* **1 Layer** = a notional position of `1 × total account capital` (equivalent to `1x` leverage).
* **0.5 Layer** = `0.5 × total account capital` (used for early entry orders to avoid missing a breakout, and for adding to positions on strong 4H confluence).
* **0.3 Layer** = `0.3 × total account capital` (used for all-weather high-sell/low-buy trades in confirmed range-bound boxes).
* **Portfolio-level risk control**: The combined notional position across `BTC + ETH + XAU` must strictly not exceed `_global.max_total_layers` (default `10.0` layers).

## Quick Start

```bash
# 1. 复制脱敏模板并填入真实子账户 APIv4 密钥
cp .env.example .env

# 2. 启动实盘/模拟盘与大方向控制面板
docker compose up -d

# 3. 离线回测（示例：近 60 天三标的组合）
docker compose run --rm freqtrade backtesting \
  --config /freqtrade/user_data/config.json \
  --strategy HumanBiasExecutionStrategy \
  --timeframe 15m --timerange 20261015-20261214
```

## Research and Iteration Log

All strategy version change rationales, backtest data comparisons, and attribution analyses are recorded in [`RESEARCH_LOG.md`](./RESEARCH_LOG.md).

## Security Guidelines

* `.env`, the trading database `*.sqlite`, runtime logs `user_data/logs/`, and historical data cache `user_data/data/` are all included in `.gitignore` and must never be committed to the Git repository.
* For live trading, always use an isolated exchange **sub-account**. Grant the API Key only "perpetual contract read/write" permissions, and never enable withdrawals or transfers.

---

## 📱 Client Co-Development and Design Specifications (Android APK & Desktop Web)

The project has fully decoupled frontend and backend (unified gateways `:18080` / `:18081`, including complete real-time market data, positions, equity curves, strategy control, wave analysis, and DeepSeek research report APIs). Community developers, UI designers, and **AI Coding Agents** are welcome to contribute:

* **Android APK client (PR #3 already merged; see `mobile_app/`)**: Design spec [`docs/MOBILE_APP_SPEC.md`](docs/MOBILE_APP_SPEC.md); GitHub Actions automatically builds the `.apk`.
* **Desktop React trading cockpit (PRs welcome; directory `web_client/`)**: The full Apple HIG × Linear dark theme spec, five-view blueprint, and complete API contract are detailed in [`docs/WEB_COCKPIT_SPEC.md`](docs/WEB_COCKPIT_SPEC.md).
* **Compliance red line**: Any GPL / AGPL / SSPL dependency is strictly prohibited (only MIT / Apache-2.0 / BSD / ISC / MPL-2.0 are allowed).

---

**📡 free trading signals — daily picks** → https://194-242-56-10.sslip.io/m/gh
