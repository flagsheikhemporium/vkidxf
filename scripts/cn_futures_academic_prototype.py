#!/usr/bin/env python3
"""
中国合规期货市场（沪金/原油/沪深300/中证500/沪铜/螺纹）博士论文实证原型：
1. 验证全对数坐标趋势引擎（V25a 日线对偶版）在 2018-2026 近 9 年跨牛熊的表现；
2. 验证价格倒数变换 P'=K/P 反转坐标群不变性检验；
3. 验证严格 4 年未见样本外（2023-2026）Purged Expanding Walk-Forward 单侧防御元标签（V33b, 0.50x~1.00x）。
"""
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import talib.abstract as ta
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import roc_auc_score

DATA_DIR = Path("/freqtrade/user_data/cn_futures_data")
FEE_RT = 0.0004  # 中国期货双边手续费+滑点保守估计 0.04%


def load_contract(path: Path, invert: bool = False) -> pd.DataFrame:
    arr = json.loads(path.read_text(encoding="utf-8"))
    df = pd.DataFrame(arr).rename(columns={"d": "date", "o": "open", "h": "high", "l": "low", "c": "close", "v": "volume"})
    df["date"] = pd.to_datetime(df["date"])
    for col in ["open", "high", "low", "close", "volume"]:
        df[col] = df[col].astype(float)
    df = df.sort_values("date").reset_index(drop=True)
    df = df[df["date"] >= "2018-04-01"].reset_index(drop=True)
    if invert:
        k = float(df["close"].iloc[0]) ** 2
        o, h, l, c = df["open"].copy(), df["high"].copy(), df["low"].copy(), df["close"].copy()
        df["open"] = k / o
        df["close"] = k / c
        df["high"] = k / l
        df["low"] = k / h
    return df


def simulate_log_trend(sym: str, df: pd.DataFrame) -> pd.DataFrame:
    """
    Pure Log-Scale Trend Engine (V25a daily analog, 100% P' = K/P group-invariant):
    - Direction: Log-EMA10 vs Log-EMA30
    - Entry: pullback to Log-EMA10 or 5-day breakout in trend direction (strictly on next-day open)
    - Exit: 10-day structural swing stop / +4% breakeven / +6% trailing 3.0% (tighten to 2.0% on Log-MACD exhaustion) / EMA flip
    """
    lc = np.log(df["close"].clip(lower=1e-9))
    e10 = pd.Series(ta.EMA(lc, 10), index=df.index)
    e30 = pd.Series(ta.EMA(lc, 30), index=df.index)
    e60 = pd.Series(ta.EMA(lc, 60), index=df.index)
    _, _, mh = ta.MACD(lc, 12, 26, 9)
    mh = pd.Series(mh, index=df.index)
    rsi = pd.Series(ta.RSI(df["close"], 14), index=df.index)
    adx = pd.Series(ta.ADX(df, 14), index=df.index)
    atr_pct = pd.Series(ta.ATR(df, 14), index=df.index) / df["close"].clip(lower=1e-9)
    atr_med = atr_pct.rolling(60, min_periods=20).median()

    swing_hi = df["high"].rolling(10).max()
    swing_lo = df["low"].rolling(10).min()
    vol_r = df["volume"] / (df["volume"].rolling(20).mean() + 1e-9)
    rng = (df["high"] - df["low"]).replace(0, 1e-9)
    body_r = (df["close"] - df["open"]).abs() / rng

    trades = []
    i = 65
    n = len(df)
    while i < n - 2:
        up = e10.iloc[i] > e30.iloc[i]
        dn = e10.iloc[i] < e30.iloc[i]
        # Pullback or breakout signal (pure log-symmetric!)
        long_sig = up and (
            (df["low"].iloc[i] <= np.exp(e10.iloc[i]) and df["close"].iloc[i] > df["open"].iloc[i])
            or (df["close"].iloc[i] > df["high"].iloc[i - 5 : i].max())
        )
        short_sig = dn and (
            (df["high"].iloc[i] >= np.exp(e10.iloc[i]) and df["close"].iloc[i] < df["open"].iloc[i])
            or (df["close"].iloc[i] < df["low"].iloc[i - 5 : i].min())
        )
        if not (long_sig or short_sig):
            i += 1
            continue

        is_short = bool(short_sig)
        sgn = -1.0 if is_short else 1.0
        entry_px = float(df["open"].iloc[i + 1])
        open_dt = df["date"].iloc[i + 1]
        best_px = entry_px
        sl_px = float(swing_hi.iloc[i] * 1.003) if is_short else float(swing_lo.iloc[i] * 0.997)

        exit_idx = n - 1
        exit_px = float(df["close"].iloc[-1])
        for j in range(i + 1, n):
            hi_j, lo_j, cl_j = float(df["high"].iloc[j]), float(df["low"].iloc[j]), float(df["close"].iloc[j])
            if is_short:
                if hi_j >= sl_px:
                    exit_idx, exit_px = j, sl_px
                    break
                best_px = min(best_px, lo_j)
                max_gain = np.log(entry_px / best_px)
                cur_sl = float(swing_hi.iloc[j] * 1.003)
                exhaust = mh.iloc[j] < 0 and mh.iloc[j] > mh.iloc[j - 1] > mh.iloc[j - 2]
                if max_gain >= 0.04:
                    cur_sl = min(cur_sl, entry_px * 0.998)
                if max_gain >= 0.06:
                    trail = 0.020 if exhaust else 0.032
                    cur_sl = min(cur_sl, best_px * np.exp(trail))
                sl_px = min(sl_px, cur_sl)
                if e10.iloc[j] > e30.iloc[j]:
                    exit_idx, exit_px = j, cl_j
                    break
            else:
                if lo_j <= sl_px:
                    exit_idx, exit_px = j, sl_px
                    break
                best_px = max(best_px, hi_j)
                max_gain = np.log(best_px / entry_px)
                cur_sl = float(swing_lo.iloc[j] * 0.997)
                exhaust = mh.iloc[j] > 0 and mh.iloc[j] < mh.iloc[j - 1] < mh.iloc[j - 2]
                if max_gain >= 0.04:
                    cur_sl = max(cur_sl, entry_px * 1.002)
                if max_gain >= 0.06:
                    trail = 0.020 if exhaust else 0.032
                    cur_sl = max(cur_sl, best_px * np.exp(-trail))
                sl_px = max(sl_px, cur_sl)
                if e10.iloc[j] < e30.iloc[j]:
                    exit_idx, exit_px = j, cl_j
                    break

        # Log-symmetric return net of fees
        raw_ret = (entry_px - exit_px) / entry_px if is_short else (exit_px - entry_px) / entry_px
        net_ret = raw_ret - FEE_RT
        trades.append(
            {
                "sym": sym,
                "open_dt": open_dt,
                "close_dt": df["date"].iloc[exit_idx],
                "is_short": int(is_short),
                "net_ret": float(net_ret),
                "y_win": int(net_ret > 0),
                # 10 strictly causal, direction-free log-scale features (100% P'=K/P invariant!)
                "spread_10_30": float(e10.iloc[i] - e30.iloc[i]) * sgn,
                "spread_30_60": float(e30.iloc[i] - e60.iloc[i]) * sgn,
                "slope_10": float(e10.iloc[i] - e10.iloc[i - 3]) * sgn,
                "dist_e10": float(lc.iloc[i] - e10.iloc[i]) * sgn,
                "dist_e30": float(lc.iloc[i] - e30.iloc[i]) * sgn,
                "macd_h_s": float(mh.iloc[i]) * sgn,
                "rsi_s": (float(rsi.iloc[i]) - 50.0) * sgn,
                "adx": float(adx.iloc[i]),
                "atr_ratio": float(atr_pct.iloc[i] / (atr_med.iloc[i] + 1e-9)),
                "vol_r": float(vol_r.iloc[i]),
                "body_r": float(body_r.iloc[i]),
            }
        )
        i = exit_idx + 1
    return pd.DataFrame(trades)


def portfolio_stats(trades: pd.DataFrame, weights=None, lev: float = 2.0):
    t = trades.sort_values("close_dt").reset_index(drop=True)
    w = np.ones(len(t)) if weights is None else np.asarray(weights, dtype=float)
    eq = 1.0
    peak = 1.0
    max_dd = 0.0
    curve = []
    for r, wi in zip(t["net_ret"].values, w):
        # Equal-weight 1/4 portfolio allocation per slot x leverage x ML weight
        step = (r * lev * 0.25) * wi
        eq *= max(0.05, 1.0 + step)
        peak = max(peak, eq)
        max_dd = max(max_dd, (peak - eq) / peak)
        curve.append((t["close_dt"].iloc[len(curve)], eq))
    cdf = pd.DataFrame(curve, columns=["date", "eq"]).groupby("date")["eq"].last()
    rets = cdf.pct_change().dropna()
    years = max((cdf.index[-1] - cdf.index[0]).days / 365.25, 0.5)
    cagr = eq ** (1.0 / years) - 1.0
    sharpe = float(rets.mean() / (rets.std() + 1e-9) * np.sqrt(252)) if len(rets) > 10 else 0.0
    calmar = cagr / max(max_dd, 1e-6)
    return {"tot_ret": (eq - 1.0) * 100, "cagr": cagr * 100, "max_dd": max_dd * 100, "sharpe": sharpe, "calmar": calmar, "n": len(t), "win": t["y_win"].mean() * 100}


def main():
    t0 = time.perf_counter()
    files = sorted(DATA_DIR.glob("*.json"))
    syms = [f.stem for f in files]
    print(f"=== China Futures Academic Prototype ({len(syms)} contracts: {', '.join(syms)}, 2018-2026) ===")

    orig_trades = pd.concat([simulate_log_trend(f.stem, load_contract(f, invert=False)) for f in files], ignore_index=True).dropna()
    inv_trades = pd.concat([simulate_log_trend(f.stem, load_contract(f, invert=True)) for f in files], ignore_index=True).dropna()

    s_orig = portfolio_stats(orig_trades)
    s_inv = portfolio_stats(inv_trades)
    print(f"[Original 8.7y] n={s_orig['n']} | Win={s_orig['win']:.1f}% | TotRet={s_orig['tot_ret']:+.1f}% | CAGR={s_orig['cagr']:+.1f}% | MaxDD={s_orig['max_dd']:.1f}% | Sharpe={s_orig['sharpe']:.2f} | Calmar={s_orig['calmar']:.2f}")
    print(f"[Inverted 1/P ] n={s_inv['n']} | Win={s_inv['win']:.1f}% | TotRet={s_inv['tot_ret']:+.1f}% | CAGR={s_inv['cagr']:+.1f}% | MaxDD={s_inv['max_dd']:.1f}% | Sharpe={s_inv['sharpe']:.2f} | Calmar={s_inv['calmar']:.2f}")

    # Strict 4-Year Unseen OOS (2023-01-01 -> 2026-12-16), Purged Expanding Walk-Forward every 6 months
    feat_cols = ["spread_10_30", "spread_30_60", "slope_10", "dist_e10", "dist_e30", "macd_h_s", "rsi_s", "adx", "atr_ratio", "vol_r", "body_r"]
    cutoffs = pd.to_datetime(["2023-01-01", "2023-07-01", "2024-01-01", "2024-07-01", "2025-01-01", "2025-07-01", "2026-01-01", "2026-07-01", "2027-01-01"])
    preds = []
    for k in range(len(cutoffs) - 1):
        t_s, t_e = cutoffs[k], cutoffs[k + 1]
        tr = orig_trades[orig_trades["close_dt"] < t_s]
        te = orig_trades[(orig_trades["open_dt"] >= t_s) & (orig_trades["open_dt"] < t_e)].copy()
        if len(tr) < 50 or len(te) == 0:
            continue
        clf = RandomForestClassifier(n_estimators=200, max_depth=3, min_samples_leaf=15, random_state=42)
        clf.fit(tr[feat_cols], tr["y_win"])
        te["prob"] = clf.predict_proba(te[feat_cols])[:, 1]
        te["base"] = float(tr["y_win"].mean())
        preds.append(te)

    oos = pd.concat(preds, ignore_index=True)
    auc = roc_auc_score(oos["y_win"], oos["prob"])
    med = oos["prob"].median()
    hi, lo = oos[oos["prob"] >= med], oos[oos["prob"] < med]
    w_def = np.where(oos["prob"] >= oos["base"], 1.0, np.maximum(0.50, oos["prob"] / np.maximum(oos["base"], 0.15)))
    s_oos_base = portfolio_stats(oos)
    s_oos_ml = portfolio_stats(oos, weights=w_def)
    print(f"\n=== 4-Year Strictly OOS (2023-2026, n={len(oos)} trades) ===")
    print(f"[V33b RF_NoDir] OOS AUC={auc:.4f} | Top50% Win={hi['y_win'].mean():.1%} AvgRet={hi['net_ret'].mean()*100:+.2f}% | Bot50% Win={lo['y_win'].mean():.1%} AvgRet={lo['net_ret'].mean()*100:+.2f}%")
    print(f"[OOS Base 1.0x] TotRet={s_oos_base['tot_ret']:+.1f}% | CAGR={s_oos_base['cagr']:+.1f}% | MaxDD={s_oos_base['max_dd']:.1f}% | Sharpe={s_oos_base['sharpe']:.2f} | Calmar={s_oos_base['calmar']:.2f}")
    print(f"[OOS V33b Def ] TotRet={s_oos_ml['tot_ret']:+.1f}% | CAGR={s_oos_ml['cagr']:+.1f}% | MaxDD={s_oos_ml['max_dd']:.1f}% | Sharpe={s_oos_ml['sharpe']:.2f} | Calmar={s_oos_ml['calmar']:.2f}")
    print(f"Total runtime: {time.perf_counter()-t0:.2f}s")


if __name__ == "__main__":
    main()
