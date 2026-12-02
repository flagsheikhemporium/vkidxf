#!/usr/bin/env python3
"""
Monthly & Pair Breakdown Analyzer for Freqtrade Backtest Results.
Zero third-party dependencies (Python stdlib only).

Usage:
    python scripts/monthly_breakdown.py
    python scripts/monthly_breakdown.py --zip user_data/backtest_results/backtest-result-xxx.zip
    python scripts/monthly_breakdown.py --markdown
"""

from __future__ import annotations

import argparse
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Tuple


def load_backtest_zip(zip_path: Path) -> Dict[str, Any]:
    with zipfile.ZipFile(zip_path, "r") as zf:
        json_names = [
            name
            for name in zf.namelist()
            if name.endswith(".json") and not name.endswith("_config.json") and not name.endswith(".meta.json")
        ]
        if not json_names:
            raise FileNotFoundError(f"No backtest result JSON found inside {zip_path}")
        target = f"{zip_path.stem}.json"
        chosen = target if target in json_names else json_names[0]
        return json.loads(zf.read(chosen).decode("utf-8"))


def resolve_default_zip(repo_root: Path) -> Path:
    results_dir = repo_root / "user_data" / "backtest_results"
    last_file = results_dir / ".last_result.json"
    if last_file.exists():
        meta = json.loads(last_file.read_text(encoding="utf-8"))
        latest_name = meta.get("latest_backtest")
        if latest_name:
            candidate = results_dir / latest_name
            if candidate.exists():
                return candidate
    zips = sorted(results_dir.glob("*.zip"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not zips:
        raise FileNotFoundError(f"No backtest .zip files found in {results_dir}")
    return zips[0]


def compute_monthly_breakdown(strategy_data: Dict[str, Any]) -> Dict[str, Any]:
    starting_balance = float(strategy_data.get("starting_balance", 100.0))
    trades = sorted(strategy_data.get("trades", []), key=lambda t: t.get("close_date", ""))

    # Group trades by close month (YYYY-MM)
    by_month: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    by_pair: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    by_tag: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for tr in trades:
        close_date = str(tr.get("close_date", ""))
        month = close_date[:7] if len(close_date) >= 7 else "UNKNOWN"
        by_month[month].append(tr)
        by_pair[str(tr.get("pair", "UNKNOWN"))].append(tr)
        by_tag[str(tr.get("enter_tag") or "untagged")].append(tr)

    total_profit_abs = sum(float(t.get("profit_abs", 0.0)) for t in trades)
    equity = starting_balance
    monthly_rows: List[Dict[str, Any]] = []

    for month in sorted(by_month.keys()):
        mtrades = by_month[month]
        start_eq = equity
        peak_eq = start_eq
        max_dd_pct = 0.0
        gross_win = 0.0
        gross_loss = 0.0
        wins = 0
        pair_pnl: Dict[str, float] = defaultdict(float)
        scalp_cnt = 0
        swing_cnt = 0

        for tr in mtrades:
            pnl = float(tr.get("profit_abs", 0.0))
            equity += pnl
            if equity > peak_eq:
                peak_eq = equity
            if peak_eq > 0:
                dd = (peak_eq - equity) / peak_eq * 100.0
                if dd > max_dd_pct:
                    max_dd_pct = dd
            if pnl > 0:
                wins += 1
                gross_win += pnl
            elif pnl < 0:
                gross_loss += abs(pnl)
            pair_pnl[str(tr.get("pair", "")).split("/")[0]] += pnl
            tag = str(tr.get("enter_tag") or "")
            if "scalp" in tag.lower():
                scalp_cnt += 1
            else:
                swing_cnt += 1

        month_pnl = equity - start_eq
        month_ret_pct = (month_pnl / start_eq * 100.0) if start_eq > 0 else 0.0
        win_rate = (wins / len(mtrades) * 100.0) if mtrades else 0.0
        pf = (gross_win / gross_loss) if gross_loss > 0 else (99.99 if gross_win > 0 else 0.0)
        share_of_total = (month_pnl / total_profit_abs * 100.0) if total_profit_abs > 0 else 0.0
        top_pair, top_pair_pnl = ("-", 0.0)
        if pair_pnl:
            top_pair, top_pair_pnl = max(pair_pnl.items(), key=lambda kv: kv[1])

        monthly_rows.append(
            {
                "month": month,
                "start_eq": start_eq,
                "end_eq": equity,
                "trades": len(mtrades),
                "wins": wins,
                "win_rate": win_rate,
                "pnl_abs": month_pnl,
                "ret_pct": month_ret_pct,
                "pf": pf,
                "max_dd_pct": max_dd_pct,
                "share_pct": share_of_total,
                "top_pair": f"{top_pair} ({top_pair_pnl:+.2f})",
                "mode_split": f"SW:{swing_cnt}/SC:{scalp_cnt}",
            }
        )

    pair_rows: List[Dict[str, Any]] = []
    for pair, ptrades in sorted(by_pair.items(), key=lambda kv: sum(float(t["profit_abs"]) for t in kv[1]), reverse=True):
        pnl = sum(float(t.get("profit_abs", 0.0)) for t in ptrades)
        wins = sum(1 for t in ptrades if float(t.get("profit_abs", 0.0)) > 0)
        pair_rows.append(
            {
                "pair": pair.split(":")[0],
                "trades": len(ptrades),
                "wins": wins,
                "win_rate": (wins / len(ptrades) * 100.0) if ptrades else 0.0,
                "pnl_abs": pnl,
                "share_pct": (pnl / total_profit_abs * 100.0) if total_profit_abs > 0 else 0.0,
            }
        )

    # Concentration & consistency audit
    pos_months = sum(1 for r in monthly_rows if r["pnl_abs"] > 0)
    total_months = len(monthly_rows)
    best_month = max(monthly_rows, key=lambda r: r["pnl_abs"]) if monthly_rows else None
    worst_month = min(monthly_rows, key=lambda r: r["pnl_abs"]) if monthly_rows else None
    top1_share = (best_month["pnl_abs"] / total_profit_abs * 100.0) if (best_month and total_profit_abs > 0) else 0.0
    ex_best_pnl = total_profit_abs - (best_month["pnl_abs"] if best_month else 0.0)
    ex_best_ret = (ex_best_pnl / starting_balance * 100.0) if starting_balance > 0 else 0.0

    return {
        "starting_balance": starting_balance,
        "final_balance": equity,
        "total_profit_abs": total_profit_abs,
        "total_profit_pct": float(strategy_data.get("profit_total", 0.0)) * 100.0,
        "max_dd_account_pct": float(strategy_data.get("max_drawdown_account", 0.0)) * 100.0,
        "sharpe": float(strategy_data.get("sharpe", 0.0)),
        "sortino": float(strategy_data.get("sortino", 0.0)),
        "calmar": float(strategy_data.get("calmar", 0.0)),
        "backtest_start": str(strategy_data.get("backtest_start", ""))[:10],
        "backtest_end": str(strategy_data.get("backtest_end", ""))[:10],
        "total_trades": len(trades),
        "monthly": monthly_rows,
        "pairs": pair_rows,
        "audit": {
            "positive_months": pos_months,
            "total_months": total_months,
            "positive_month_ratio": (pos_months / total_months * 100.0) if total_months else 0.0,
            "best_month": best_month["month"] if best_month else "-",
            "best_month_pnl": best_month["pnl_abs"] if best_month else 0.0,
            "best_month_ret": best_month["ret_pct"] if best_month else 0.0,
            "worst_month": worst_month["month"] if worst_month else "-",
            "worst_month_pnl": worst_month["pnl_abs"] if worst_month else 0.0,
            "worst_month_ret": worst_month["ret_pct"] if worst_month else 0.0,
            "top1_month_share_pct": top1_share,
            "ex_best_month_pnl": ex_best_pnl,
            "ex_best_month_ret_pct": ex_best_ret,
        },
    }


def render_markdown(strategy_name: str, summary: Dict[str, Any], zip_name: str) -> str:
    lines: List[str] = []
    lines.append(f"### 分段月度收益拆解 · `{strategy_name}`")
    lines.append(
        f"- **回测区间**：`{summary['backtest_start']} → {summary['backtest_end']}` | "
        f"**样本文件**：`{zip_name}` | "
        f"**总收益**：`{summary['total_profit_pct']:+.2f}%` (`{summary['total_profit_abs']:+.2f} USDT`) | "
        f"**总笔数**：`{summary['total_trades']}` | "
        f"**Sharpe**：`{summary['sharpe']:.2f}` | **Calmar**：`{summary['calmar']:.2f}`"
    )
    lines.append("")
    lines.append("| 月份 | 期初净值 | 期末净值 | 当月盈亏 (U) | 当月收益率 | 笔数 | 胜率 | 盈亏比 | 月内最大回撤 | 盈利占比 | 主力品种 | SW/SC |")
    lines.append("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: |")
    for r in summary["monthly"]:
        pf_str = f"{r['pf']:.2f}" if r["pf"] < 99.0 else "INF"
        lines.append(
            f"| {r['month']} | {r['start_eq']:.2f} | {r['end_eq']:.2f} | "
            f"**{r['pnl_abs']:+.2f}** | **{r['ret_pct']:+.2f}%** | {r['trades']} | "
            f"{r['win_rate']:.1f}% | {pf_str} | {r['max_dd_pct']:.2f}% | "
            f"{r['share_pct']:.1f}% | {r['top_pair']} | {r['mode_split']} |"
        )

    lines.append("")
    lines.append("#### 按品种收益归因")
    lines.append("| 品种 | 笔数 | 胜数 | 胜率 | 净盈亏 (U) | 占总盈利比 |")
    lines.append("| :--- | :---: | :---: | :---: | :---: | :---: |")
    for p in summary["pairs"]:
        lines.append(
            f"| {p['pair']} | {p['trades']} | {p['wins']} | {p['win_rate']:.1f}% | "
            f"{p['pnl_abs']:+.2f} | {p['share_pct']:.1f}% |"
        )

    a = summary["audit"]
    lines.append("")
    lines.append("#### 集中度与稳健性审计")
    lines.append(
        f"- **盈利月份占比**：`{a['positive_months']}/{a['total_months']}` ({a['positive_month_ratio']:.1f}%)"
    )
    lines.append(
        f"- **最强单月**：`{a['best_month']}` (`{a['best_month_pnl']:+.2f} U` / `{a['best_month_ret']:+.2f}%`，占总盈利 `{a['top1_month_share_pct']:.1f}%`)"
    )
    lines.append(
        f"- **最弱单月**：`{a['worst_month']}` (`{a['worst_month_pnl']:+.2f} U` / `{a['worst_month_ret']:+.2f}%`)"
    )
    lines.append(
        f"- **剔除最强单月后剩余净利**：`{a['ex_best_month_pnl']:+.2f} U`（相对初始本金 `{a['ex_best_month_ret_pct']:+.2f}%`）"
    )
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Freqtrade backtest monthly & pair breakdown analyzer.")
    parser.add_argument("--zip", dest="zip_path", type=str, default=None, help="Path to Freqtrade backtest .zip")
    parser.add_argument("--strategy", type=str, default=None, help="Specific strategy name inside the zip")
    parser.add_argument("--markdown", action="store_true", help="Output GitHub-flavored Markdown tables")
    parser.add_argument("--json", dest="as_json", action="store_true", help="Output raw JSON")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    zip_path = Path(args.zip_path).resolve() if args.zip_path else resolve_default_zip(repo_root)
    payload = load_backtest_zip(zip_path)
    strategies = payload.get("strategy", {})
    if not strategies:
        print(f"No strategy data found in {zip_path}", file=sys.stderr)
        return 1

    selected_names = [args.strategy] if args.strategy else list(strategies.keys())
    for name in selected_names:
        if name not in strategies:
            print(f"Strategy '{name}' not found. Available: {list(strategies.keys())}", file=sys.stderr)
            return 1
        summary = compute_monthly_breakdown(strategies[name])
        if args.as_json:
            print(json.dumps({name: summary}, ensure_ascii=False, indent=2))
        else:
            print(render_markdown(name, summary, zip_path.name))
            if len(selected_names) > 1:
                print("\n---\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
