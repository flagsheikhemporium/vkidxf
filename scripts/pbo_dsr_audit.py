#!/usr/bin/env python3
# free signals: https://194-242-56-10.sslip.io/m/gh
"""
PBO (Probability of Backtest Overfitting via CSCV) & DSR (Deflated Sharpe Ratio) Auditor.

Implements:
  1. Bailey, Borwein, Lopez de Prado & Zhu (2014) - CSCV Probability of Backtest Overfitting (PBO)
  2. Bailey & Lopez de Prado (2014) - The Deflated Sharpe Ratio (DSR) with skewness/kurtosis correction

Zero third-party dependencies (Python stdlib only; MIT-compatible).

Usage:
    python scripts/pbo_dsr_audit.py
    python scripts/pbo_dsr_audit.py --window 2026-06-18:2026-12-14 --trials 40 --blocks 10 --markdown
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
import statistics
import sys
import zipfile
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List, Tuple

EULER_GAMMA = 0.5772156649015329


def norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def norm_ppf(p: float) -> float:
    """Acklam's rational approximation for standard normal inverse CDF (error < 1.15e-9)."""
    if p <= 0.0:
        return -1e9
    if p >= 1.0:
        return 1e9
    a = [
        -3.969683028665376e01,
        2.209460984245205e02,
        -2.759285104469687e02,
        1.383577518672690e02,
        -3.066479806614716e01,
        2.506628277459239e00,
    ]
    b = [
        -5.447609879822406e01,
        1.615858368580409e02,
        -1.556989798598866e02,
        6.680131188771972e01,
        -1.328068155288572e01,
    ]
    c = [
        -7.784894002430293e-03,
        -3.223964580411365e-01,
        -2.400758277161838e00,
        -2.549732539343734e00,
        4.374664141464968e00,
        2.938163982698783e00,
    ]
    d = [
        7.784695709041462e-03,
        3.224671290700398e-01,
        2.445134137142996e00,
        3.754408661907416e00,
    ]
    plow = 0.02425
    phigh = 1.0 - plow
    if p < plow:
        q = math.sqrt(-2.0 * math.log(p))
        return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / (
            (((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0
        )
    if p <= phigh:
        q = p - 0.5
        r = q * q
        return (
            (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
            / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0)
        )
    q = math.sqrt(-2.0 * math.log(1.0 - p))
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / (
        (((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0
    )


def build_daily_returns(strategy_data: Dict[str, Any], start_d: date, end_d: date) -> List[float]:
    starting_balance = float(strategy_data.get("starting_balance", 1000.0))
    daily_pnl: Dict[str, float] = defaultdict(float)
    for tr in strategy_data.get("trades", []):
        cd = str(tr.get("close_date", ""))[:10]
        daily_pnl[cd] += float(tr.get("profit_abs", 0.0))

    returns: List[float] = []
    eq = starting_balance
    cur = start_d
    while cur <= end_d:
        ds = cur.isoformat()
        pnl = daily_pnl.get(ds, 0.0)
        r = (pnl / eq) if eq > 0 else 0.0
        returns.append(r)
        eq += pnl
        cur += timedelta(days=1)
    return returns


def sharpe_non_annual(rets: List[float]) -> float:
    n = len(rets)
    if n < 2:
        return 0.0
    mu = sum(rets) / n
    var = sum((r - mu) ** 2 for r in rets) / (n - 1)
    sd = math.sqrt(var)
    return (mu / sd) if sd > 1e-12 else 0.0


def moments(rets: List[float]) -> Tuple[float, float, float, float]:
    """Return (mean, std, skewness, kurtosis) where normal kurtosis == 3.0."""
    n = len(rets)
    mu = sum(rets) / n
    diffs = [r - mu for r in rets]
    m2 = sum(x * x for x in diffs) / n
    sd = math.sqrt(sum(x * x for x in diffs) / (n - 1)) if n > 1 else 0.0
    if m2 <= 1e-18:
        return mu, sd, 0.0, 3.0
    m3 = sum(x ** 3 for x in diffs) / n
    m4 = sum(x ** 4 for x in diffs) / n
    skew = m3 / (m2 ** 1.5)
    kurt = m4 / (m2 ** 2)
    return mu, sd, skew, kurt


def compute_dsr(rets: List[float], n_trials: int, sr_cross_var: float | None = None) -> Dict[str, float]:
    """Bailey & Lopez de Prado (2014) Deflated Sharpe Ratio on non-annualized daily SR."""
    t = len(rets)
    sr_hat = sharpe_non_annual(rets)
    sr_ann = sr_hat * math.sqrt(365.0)
    _, _, skew, kurt = moments(rets)

    # Expected maximum SR under null across N trials
    if n_trials <= 1:
        sr0 = 0.0
    else:
        z1 = norm_ppf(1.0 - 1.0 / n_trials)
        z2 = norm_ppf(1.0 - 1.0 / (n_trials * math.e))
        # Cross-sectional variance of daily SRs; fallback to 1/T (theoretical null variance)
        var_sr = sr_cross_var if (sr_cross_var is not None and sr_cross_var > 0) else (1.0 / max(t - 1, 1))
        sr0 = math.sqrt(var_sr) * ((1.0 - EULER_GAMMA) * z1 + EULER_GAMMA * z2)

    denom_sq = max(1e-9, 1.0 - skew * sr_hat + ((kurt - 1.0) / 4.0) * (sr_hat ** 2))
    z_stat = (sr_hat - sr0) * math.sqrt(max(t - 1, 1)) / math.sqrt(denom_sq)
    dsr_prob = norm_cdf(z_stat)
    psr_prob = norm_cdf(sr_hat * math.sqrt(max(t - 1, 1)) / math.sqrt(denom_sq))
    return {
        "sr_daily": sr_hat,
        "sr_annual": sr_ann,
        "skew": skew,
        "kurtosis": kurt,
        "sr0_daily": sr0,
        "sr0_annual": sr0 * math.sqrt(365.0),
        "psr": psr_prob,
        "dsr": dsr_prob,
    }


def compute_cscv_pbo(matrix: Dict[str, List[float]], n_blocks: int = 10) -> Dict[str, Any]:
    """CSCV-PBO across M strategies and S even time blocks."""
    names = list(matrix.keys())
    m = len(names)
    if m < 3:
        raise ValueError(f"Need at least 3 strategies for CSCV-PBO, got {m}")
    t = len(matrix[names[0]])
    if n_blocks % 2 != 0 or n_blocks < 4:
        raise ValueError("n_blocks must be an even integer >= 4")

    # Partition [0, T) into n_blocks contiguous slices
    block_size = t // n_blocks
    usable_t = block_size * n_blocks
    blocks: List[List[List[float]]] = []  # blocks[b][strat_idx] = list of daily returns
    for b in range(n_blocks):
        s_idx = b * block_size
        e_idx = s_idx + block_size
        blocks.append([matrix[name][s_idx:e_idx] for name in names])

    half = n_blocks // 2
    all_idx = set(range(n_blocks))
    logits: List[float] = []
    oos_ranks: List[float] = []
    is_winner_counts: Dict[str, int] = defaultdict(int)
    oos_neg_sr_count = 0
    overfit_count = 0

    for train_combo in itertools.combinations(range(n_blocks), half):
        train_set = set(train_combo)
        test_combo = tuple(sorted(all_idx - train_set))

        train_srs: List[float] = []
        test_srs: List[float] = []
        for s_i in range(m):
            tr_r: List[float] = []
            te_r: List[float] = []
            for b in train_combo:
                tr_r.extend(blocks[b][s_i])
            for b in test_combo:
                te_r.extend(blocks[b][s_i])
            train_srs.append(sharpe_non_annual(tr_r))
            test_srs.append(sharpe_non_annual(te_r))

        best_i = max(range(m), key=lambda i: train_srs[i])
        is_winner_counts[names[best_i]] += 1
        winner_oos_sr = test_srs[best_i]
        if winner_oos_sr <= 0.0:
            oos_neg_sr_count += 1

        # Rank of IS winner in OOS (1 = worst, m = best), handle ties by midrank
        less = sum(1 for v in test_srs if v < winner_oos_sr)
        equal = sum(1 for v in test_srs if v == winner_oos_sr)
        rank = less + 0.5 * (equal + 1.0)
        omega = rank / (m + 1.0)
        omega = min(max(omega, 1e-6), 1.0 - 1e-6)
        lam = math.log(omega / (1.0 - omega))
        logits.append(lam)
        oos_ranks.append(omega)
        if lam <= 0.0:
            overfit_count += 1

    total_combos = len(logits)
    pbo = overfit_count / total_combos
    prob_oos_loss = oos_neg_sr_count / total_combos
    median_logit = statistics.median(logits)
    mean_oos_rank = sum(oos_ranks) / total_combos
    return {
        "n_strategies": m,
        "usable_days": usable_t,
        "n_blocks": n_blocks,
        "n_splits": total_combos,
        "pbo": pbo,
        "prob_oos_neg_sr": prob_oos_loss,
        "median_logit": median_logit,
        "mean_oos_percentile": mean_oos_rank,
        "is_winner_freq": sorted(is_winner_counts.items(), key=lambda kv: kv[1], reverse=True),
    }


def collect_strategies(results_dir: Path, target_window: str | None, min_balance: float = 500.0) -> Tuple[str, date, date, Dict[str, Dict[str, Any]]]:
    collected: Dict[str, Dict[str, Any]] = {}
    window_counts: Dict[str, int] = defaultdict(int)
    raw_entries: List[Tuple[str, str, str, Dict[str, Any]]] = []

    for zp in sorted(results_dir.glob("*.zip"), key=lambda x: x.stat().st_mtime, reverse=True):
        try:
            with zipfile.ZipFile(zp) as zf:
                jns = [n for n in zf.namelist() if n.endswith(".json") and not n.endswith("_config.json") and not n.endswith(".meta.json")]
                if not jns:
                    continue
                payload = json.loads(zf.read(jns[0]).decode("utf-8"))
                for sname, sdata in payload.get("strategy", {}).items():
                    bal = float(sdata.get("starting_balance", 0.0))
                    if bal < min_balance:
                        continue
                    sd = str(sdata.get("backtest_start", ""))[:10]
                    ed = str(sdata.get("backtest_end", ""))[:10]
                    win = f"{sd}:{ed}"
                    window_counts[win] += 1
                    raw_entries.append((win, zp.stem, sname, sdata))
        except Exception:
            continue

    if not raw_entries:
        raise FileNotFoundError(f"No valid backtest results (starting_balance >= {min_balance}) found in {results_dir}")

    chosen_win = target_window if target_window else max(window_counts.items(), key=lambda kv: kv[1])[0]
    seen_signatures = set()
    for win, zstem, sname, sdata in raw_entries:
        if win != chosen_win:
            continue
        # Deduplicate identical runs by (trades_count, rounded total_profit)
        sig = (len(sdata.get("trades", [])), round(float(sdata.get("profit_total", 0.0)), 6))
        if sig in seen_signatures:
            continue
        seen_signatures.add(sig)
        label = sname
        if label in collected:
            label = f"{sname}@{zstem[-8:]}"
        collected[label] = sdata

    s_str, e_str = chosen_win.split(":")
    return chosen_win, date.fromisoformat(s_str), date.fromisoformat(e_str), collected


def main() -> int:
    parser = argparse.ArgumentParser(description="CSCV-PBO & DSR Backtest Overfitting Auditor")
    parser.add_argument("--window", type=str, default=None, help="Target window YYYY-MM-DD:YYYY-MM-DD (default: most populated)")
    parser.add_argument("--blocks", type=int, default=10, help="Number of CSCV even time blocks (default: 10 -> 252 splits)")
    parser.add_argument("--trials", type=int, default=40, help="Historical total trials N for DSR penalty (default: 40)")
    parser.add_argument("--min-balance", type=float, default=500.0, help="Minimum starting balance filter to avoid 100U/1000U mixing")
    parser.add_argument("--markdown", action="store_true", help="Output GitHub-flavored Markdown report")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    results_dir = repo_root / "user_data" / "backtest_results"
    win, start_d, end_d, strats = collect_strategies(results_dir, args.window, args.min_balance)

    daily_matrix: Dict[str, List[float]] = {
        name: build_daily_returns(sdata, start_d, end_d) for name, sdata in strats.items()
    }
    daily_srs = [sharpe_non_annual(r) for r in daily_matrix.values()]
    sr_cross_var = statistics.variance(daily_srs) if len(daily_srs) > 1 else None

    pbo_res = compute_cscv_pbo(daily_matrix, n_blocks=args.blocks)

    # Sort strategies by total profit desc
    ranked = sorted(strats.items(), key=lambda kv: float(kv[1].get("profit_total", 0.0)), reverse=True)
    champion_name, champion_data = ranked[0]
    champ_rets = daily_matrix[champion_name]

    dsr_m = compute_dsr(champ_rets, n_trials=len(strats), sr_cross_var=sr_cross_var)
    dsr_40 = compute_dsr(champ_rets, n_trials=args.trials, sr_cross_var=sr_cross_var)
    dsr_100 = compute_dsr(champ_rets, n_trials=100, sr_cross_var=sr_cross_var)

    print(f"### PBO 过拟合概率 & DSR 压缩夏普体检报告")
    print(
        f"- **审计窗口**：`{win}` (`{len(champ_rets)}` 天) | "
        f"**同口径去重候选变体**：`{len(strats)}` 个 | "
        f"**CSCV 切分**：`S={args.blocks}` (`{pbo_res['n_splits']}` 次对称交叉验证)"
    )
    print("")
    print("#### 1. CSCV 过拟合概率（PBO）核心结果")
    print("| 指标 | 数值 | 机构级判读标准 |")
    print("| :--- | :---: | :--- |")
    pbo_pct = pbo_res["pbo"] * 100.0
    pbo_verdict = "优秀（极低过拟合风险）" if pbo_pct < 20 else ("中等（需配合 OOS 监控）" if pbo_pct < 50 else "警告（高过拟合风险）")
    print(f"| **过拟合概率 PBO** | **`{pbo_pct:.2f}%`** | `< 20%` 优秀 · `20~50%` 中等 · `>= 50%` 严重过拟合 → **{pbo_verdict}** |")
    print(f"| 样本内冠军在样本外亏损概率 (`OOS SR <= 0`) | `{pbo_res['prob_oos_neg_sr'] * 100.0:.2f}%` | 越接近 `0%` 越稳健 |")
    print(f"| 样本内冠军在样本外平均排名分位 | `{pbo_res['mean_oos_percentile'] * 100.0:.1f}%` | `> 50%` 表示样本外稳定跑赢中位数 |")
    print(f"| Logit 退化度中位数 | `{pbo_res['median_logit']:+.3f}` | `> 0` 表示无系统性样本外退化 |")
    print("")

    print(f"#### 2. 冠军策略 `{champion_name}` 多重检验 DSR（压缩夏普比率）")
    print(
        f"- 日频真实统计：年化夏普 `{dsr_40['sr_annual']:.2f}` | "
        f"偏度 `{dsr_40['skew']:+.2f}` | 峰度 `{dsr_40['kurtosis']:.2f}` | "
        f"单次检验概率夏普 PSR = **`{dsr_40['psr'] * 100.0:.2f}%`**"
    )
    print("")
    print("| 惩罚情景（历史累计尝试次数 N） | 零假设预期最高夏普门槛 SR0 | DSR 后验置信度 | 结论 |")
    print("| :--- | :---: | :---: | :--- |")
    for label, n_val, res in [
        (f"当前同口径矩阵 (N={len(strats)})", len(strats), dsr_m),
        (f"全项目 V0~V40 历史试错 (N={args.trials})", args.trials, dsr_40),
        ("极端压力假设 (N=100)", 100, dsr_100),
    ]:
        verdict = "通过 (>=95%)" if res["dsr"] >= 0.95 else ("中等可信 (80~95%)" if res["dsr"] >= 0.80 else "未达显著 (<80%)")
        print(f"| {label} | `{res['sr0_annual']:.2f}` | **`{res['dsr'] * 100.0:.2f}%`** | {verdict} |")
    print("")

    print("#### 3. 纳入 CSCV-PBO 矩阵的真实变体一览")
    print("| 策略变体 | 笔数 | 总收益 | 日频年化夏普 | CSCV 样本内夺冠次数 | DSR (N=40) |")
    print("| :--- | :---: | :---: | :---: | :---: | :---: |")
    win_map = dict(pbo_res["is_winner_freq"])
    for name, sdata in ranked:
        r = daily_matrix[name]
        d = compute_dsr(r, n_trials=args.trials, sr_cross_var=sr_cross_var)
        print(
            f"| `{name}` | {len(sdata.get('trades', []))} | "
            f"`{float(sdata.get('profit_total', 0.0)) * 100.0:+.2f}%` | "
            f"`{d['sr_annual']:.2f}` | {win_map.get(name, 0)}/{pbo_res['n_splits']} | "
            f"`{d['dsr'] * 100.0:.1f}%` |"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
