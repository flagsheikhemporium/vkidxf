#!/usr/bin/env python3
# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""
V33b 轻量级元标签随机森林（Meta-Labeling）一键离线训练脚本
- 依赖：仅使用 Freqtrade 容器内置 scikit-learn / joblib / talib（全 BSD/MIT 宽松协议，零新增依赖）
- 训练速度：纯 CPU ~1.5 秒；生成模型仅 ~150 KB
- 实盘自动热加载：HumanBiasExecutionStrategy 按文件 mtime 自动重载，重训无需重启机器人

容器内一键重训示例（Windows PowerShell）：
  docker compose run --rm -T --entrypoint python3 freqtrade /freqtrade/scripts/train_meta_model.py
"""
import glob
import json
import os
import subprocess
import sys
import tempfile
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import talib.abstract as ta
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import roc_auc_score

USER_DATA = Path("/freqtrade/user_data")
DATA_DIR = USER_DATA / "data" / "binance" / "futures"
MODEL_DIR = USER_DATA / "models"
MODEL_PATH = MODEL_DIR / "meta_rf_v33b.joblib"

FEATURE_COLS = [
    "is_scout",
    "log_ema_spread_4h",
    "log_ema_slope_4h",
    "dist_ema20_15m",
    "dist_ema20_4h",
    "atr_ratio_4h",
    "adx_1h",
    "adx_4h",
    "rsi_15m_s",
    "rsi_4h_s",
    "macd_hist_4h_s",
    "macd_hist_12h_s",
    "vol_ratio_15m",
    "body_ratio_15m",
]


def export_baseline_trades(tmp_dir: Path) -> pd.DataFrame:
    bt_cfg = {
        "max_open_trades": 6,
        "stake_currency": "USDT",
        "stake_amount": "unlimited",
        "tradable_balance_ratio": 0.99,
        "dry_run": True,
        "dry_run_wallet": 1000,
        "trading_mode": "futures",
        "margin_mode": "isolated",
        "entry_pricing": {"price_side": "same", "use_order_book": True, "order_book_top": 1},
        "exit_pricing": {"price_side": "same", "use_order_book": True, "order_book_top": 1},
        "api_server": {
            "enabled": False,
            "listen_ip_address": "127.0.0.1",
            "listen_port": 8080,
            "username": "a",
            "password": "b",
            "jwt_secret_key": "12345678901234567890123456789012",
        },
        "exchange": {
            "name": "binance",
            "key": "",
            "secret": "",
            "pair_whitelist": ["BTC/USDT:USDT", "ETH/USDT:USDT", "SOL/USDT:USDT"],
            "pair_blacklist": [],
        },
        "pairlists": [{"method": "StaticPairList"}],
    }
    cfg_path = tmp_dir / "bt_cfg.json"
    res_dir = tmp_dir / "results"
    res_dir.mkdir(parents=True, exist_ok=True)
    cfg_path.write_text(json.dumps(bt_cfg), encoding="utf-8")

    env = os.environ.copy()
    env["V33_DISABLE_ML"] = "1"
    cmd = [
        "freqtrade",
        "backtesting",
        "--config",
        str(cfg_path),
        "--timeframe",
        "15m",
        "--dry-run-wallet",
        "1000",
        "--strategy",
        "HumanBiasExecutionStrategy",
        "--export",
        "trades",
        "--backtest-directory",
        str(res_dir),
        "--fee",
        "0.0005",
    ]
    print("[train_meta_model] Exporting pure V25a baseline trades...")
    proc = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if proc.returncode != 0:
        print(proc.stdout[-1000:])
        print(proc.stderr[-1000:], file=sys.stderr)
        raise RuntimeError(f"Baseline backtesting failed with code {proc.returncode}")

    zips = sorted(glob.glob(str(res_dir / "backtest-result-*.zip")))
    if not zips:
        raise FileNotFoundError("No backtest result zip generated")
    with zipfile.ZipFile(zips[-1]) as zf:
        jnames = [n for n in zf.namelist() if n.endswith(".json") and not n.endswith("_config.json")]
        data = json.loads(zf.read(jnames[0]))
    trades = data["strategy"]["HumanBiasExecutionStrategy"]["trades"]
    df = pd.DataFrame(trades)
    df["open_dt"] = pd.to_datetime(df["open_timestamp"], unit="ms", utc=True)
    df["close_dt"] = pd.to_datetime(df["close_timestamp"], unit="ms", utc=True)
    return df.sort_values("open_dt").reset_index(drop=True)


def load_pair_features(pair: str) -> pd.DataFrame:
    stem = pair.replace("/", "_").replace(":", "_")
    df15 = pd.read_feather(DATA_DIR / f"{stem}-15m-futures.feather").sort_values("date").reset_index(drop=True)
    df1h = pd.read_feather(DATA_DIR / f"{stem}-1h-futures.feather").sort_values("date").reset_index(drop=True)
    df4h = pd.read_feather(DATA_DIR / f"{stem}-4h-futures.feather").sort_values("date").reset_index(drop=True)

    # 15m strictly causal indicators
    lc15 = np.log(df15["close"].astype(float).clip(lower=1e-9))
    df15["log_c"] = lc15
    df15["log_ema20_15m"] = ta.EMA(lc15, timeperiod=20)
    df15["rsi_15m"] = ta.RSI(df15["close"], timeperiod=14)
    df15["vol_ratio_15m"] = df15["volume"] / (df15["volume"].rolling(20).mean() + 1e-9)
    rng = (df15["high"] - df15["low"]).replace(0, np.nan)
    df15["body_ratio_15m"] = (df15["close"] - df15["open"]).abs() / rng

    # 1h completed candles (shift 1)
    df1h["adx_1h"] = pd.Series(ta.ADX(df1h, timeperiod=14), index=df1h.index).shift(1)
    df1h = df1h[["date", "adx_1h"]].copy()

    # 4h completed candles (shift 1) + internal 12h resampled MACD (100% parity with live strategy)
    lc4 = np.log(df4h["close"].astype(float).clip(lower=1e-9))
    e20 = pd.Series(ta.EMA(lc4, timeperiod=20), index=df4h.index)
    e52 = pd.Series(ta.EMA(lc4, timeperiod=52), index=df4h.index)
    _, _, mh4 = ta.MACD(lc4, fastperiod=12, slowperiod=26, signalperiod=9)
    atr4 = pd.Series(ta.ATR(df4h, timeperiod=14), index=df4h.index) / df4h["close"].replace(0, 1e-9)
    atr4_med = atr4.rolling(60, min_periods=20).median()

    df_12h = df4h[["date", "close"]].set_index("date").resample("12h").last().dropna()
    lc12 = np.log(df_12h["close"].astype(float).clip(lower=1e-9))
    _, _, mh12 = ta.MACD(lc12, fastperiod=12, slowperiod=26, signalperiod=9)
    df_12h["macd_hist_12h"] = pd.Series(mh12, index=df_12h.index).shift(1)
    aligned_12h = df_12h["macd_hist_12h"].reindex(df4h["date"], method="ffill").values

    df4h["log_ema20_4h"] = e20.shift(1)
    df4h["log_ema_spread_4h"] = (e20 - e52).shift(1)
    df4h["log_ema_slope_4h"] = (e20 - e20.shift(3)).shift(1)
    df4h["atr_ratio_4h"] = (atr4 / (atr4_med + 1e-9)).shift(1)
    df4h["adx_4h"] = pd.Series(ta.ADX(df4h, timeperiod=14), index=df4h.index).shift(1)
    df4h["rsi_4h"] = pd.Series(ta.RSI(df4h["close"], timeperiod=14), index=df4h.index).shift(1)
    df4h["macd_hist_4h"] = pd.Series(mh4, index=df4h.index).shift(1)
    df4h["macd_hist_12h"] = pd.Series(aligned_12h, index=df4h.index)
    df4h = df4h[
        [
            "date",
            "log_ema20_4h",
            "log_ema_spread_4h",
            "log_ema_slope_4h",
            "atr_ratio_4h",
            "adx_4h",
            "rsi_4h",
            "macd_hist_4h",
            "macd_hist_12h",
        ]
    ].copy()

    for sub in (df1h, df4h):
        sub["date"] = sub["date"].astype(df15["date"].dtype)

    m = pd.merge_asof(df15, df1h, on="date", direction="backward")
    m = pd.merge_asof(m, df4h, on="date", direction="backward")
    m["signal_dt"] = m["date"] + pd.Timedelta(minutes=15)
    return m


def build_dataset(trades: pd.DataFrame) -> pd.DataFrame:
    # Only train on SWING trend trades (exclude range_box_ / scalp_mr_)
    swing = trades[~trades["enter_tag"].astype(str).str.startswith(("range_box_", "scalp_mr_"))].copy()
    feat_map = {p: load_pair_features(p) for p in swing["pair"].unique()}
    rows = []
    for _, tr in swing.iterrows():
        fdf = feat_map[tr["pair"]]
        sub = fdf[fdf["signal_dt"] <= tr["open_dt"]]
        if len(sub) == 0:
            continue
        r = sub.iloc[-1]
        sgn = -1.0 if tr["is_short"] else 1.0
        rows.append(
            {
                "open_dt": tr["open_dt"],
                "close_dt": tr["close_dt"],
                "y_win": int(tr["profit_ratio"] > 0),
                "is_scout": int(str(tr.get("enter_tag", "")).startswith("scout_")),
                "log_ema_spread_4h": float(r["log_ema_spread_4h"]) * sgn,
                "log_ema_slope_4h": float(r["log_ema_slope_4h"]) * sgn,
                "dist_ema20_15m": float(r["log_c"] - r["log_ema20_15m"]) * sgn,
                "dist_ema20_4h": float(r["log_c"] - r["log_ema20_4h"]) * sgn,
                "atr_ratio_4h": float(r["atr_ratio_4h"]),
                "adx_1h": float(r["adx_1h"]),
                "adx_4h": float(r["adx_4h"]),
                "rsi_15m_s": (float(r["rsi_15m"]) - 50.0) * sgn,
                "rsi_4h_s": (float(r["rsi_4h"]) - 50.0) * sgn,
                "macd_hist_4h_s": float(r["macd_hist_4h"]) * sgn,
                "macd_hist_12h_s": float(r["macd_hist_12h"]) * sgn,
                "vol_ratio_15m": float(r["vol_ratio_15m"]),
                "body_ratio_15m": float(r["body_ratio_15m"]),
            }
        )
    return pd.DataFrame(rows).dropna().reset_index(drop=True)


def compute_oos_auc(ds: pd.DataFrame) -> float:
    mid = ds["open_dt"].min() + (ds["open_dt"].max() - ds["open_dt"].min()) / 2
    tr = ds[ds["close_dt"] < mid]
    te = ds[ds["open_dt"] >= mid]
    if len(tr) < 30 or len(te) < 20 or te["y_win"].nunique() < 2:
        return 0.5
    clf = RandomForestClassifier(n_estimators=200, max_depth=3, min_samples_leaf=12, random_state=42)
    clf.fit(tr[FEATURE_COLS], tr["y_win"])
    return float(roc_auc_score(te["y_win"], clf.predict_proba(te[FEATURE_COLS])[:, 1]))


def main():
    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory() as td:
        trades = export_baseline_trades(Path(td))
    ds = build_dataset(trades)
    oos_auc = compute_oos_auc(ds)

    clf = RandomForestClassifier(n_estimators=200, max_depth=3, min_samples_leaf=12, random_state=42)
    clf.fit(ds[FEATURE_COLS], ds["y_win"])
    base_rate = float(ds["y_win"].mean())

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    bundle = {
        "version": "v33b_rf_nodir",
        "model": clf,
        "feature_cols": FEATURE_COLS,
        "base_win_rate": base_rate,
        "n_samples": int(len(ds)),
        "oos_auc": round(oos_auc, 4),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    tmp_path = MODEL_PATH.with_suffix(".joblib.tmp")
    joblib.dump(bundle, tmp_path, compress=3)
    tmp_path.replace(MODEL_PATH)

    size_kb = MODEL_PATH.stat().st_size / 1024.0
    print(
        f"[train_meta_model] Saved {MODEL_PATH} ({size_kb:.1f} KB) | "
        f"n={len(ds)} | base_win={base_rate:.3f} | 50/50 OOS AUC={oos_auc:.4f} | "
        f"total={time.perf_counter()-t0:.2f}s"
    )


if __name__ == "__main__":
    main()
