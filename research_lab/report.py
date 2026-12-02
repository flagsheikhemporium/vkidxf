import csv
import json
import random
import sys
import zipfile
from collections import defaultdict
from html import escape
from pathlib import Path


def results(folder):
    archive, = folder.glob('*.zip')
    with zipfile.ZipFile(archive) as bundle:
        stats = json.loads(bundle.read(archive.stem + '.json'))['strategy']
    command = json.loads((folder / 'command.json').read_text())
    span = command[command.index('--timerange') + 1]
    if set(stats) != set(command[command.index('--strategy-list') + 1:]):
        raise ValueError(f'Incomplete strategies: {folder}')
    for data in stats.values():
        dates = [data[key][:10].replace('-', '') for key in ('backtest_start','backtest_end')]
        if '-'.join(dates) != span:
            raise ValueError(f'Incomplete period: {dates} vs {span}')
    return sorted(stats.items(), key=lambda item: item[1]['profit_total'] - item[1]['max_drawdown_account'], reverse=True)


def winner(folder):
    return results(folder)[0][0]


def stress(trades):
    gains = [trade['profit_abs'] for trade in sorted(trades, key=lambda trade: trade['close_date'])]
    if not gains:
        return [0, 0, 0]
    randomizer = random.Random(20261215)
    samples = []
    for trial in range(1000):
        path = []
        while len(path) < len(gains):
            start = randomizer.randrange(len(gains))
            path.extend(gains[(start + offset) % len(gains)] for offset in range(5))
        samples.append(sum(path[:len(gains)]))
    turnover = sum(trade['stake_amount'] * trade['leverage'] * 2 for trade in trades)
    biggest = sorted((gain for gain in gains if gain > 0), reverse=True)[:3]
    return [sum(gains) - turnover * 0.0005, sum(gains) - sum(biggest), sorted(samples)[49]]


def render(run):
    config = json.loads((run / 'config.json').read_text())
    exchange = config['exchange']['name']
    coins = ' + '.join(pair.split('/')[0] for pair in config['exchange']['pair_whitelist'])
    settings = f"{coins} 永续 / {config['timeframe']} / {config['dry_run_wallet']} USDT / 单边费率 {config['fee']:.2%}"
    page = ['''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>Quant Lab</title><style>body{max-width:1120px;margin:5% auto;padding:0 18px;font:15px/1.7 system-ui;color:#173146;background:#f3f7fa}
    section{background:white;padding:20px;margin:22px 0;border-radius:14px;overflow:auto}table{width:100%;white-space:nowrap;border-collapse:collapse;font-variant-numeric:tabular-nums}
    td,th{text-align:right;padding:9px;border-bottom:1px solid #dae4eb}td:first-child,th:first-child{text-align:left}summary{cursor:pointer;color:#08796e}small{color:#965405}h2{margin:0}</style>''',
    f'<h1>Quant Lab · {escape(exchange.upper())}</h1>{escape(settings)} / 机械方向 · 非实盘',
    '<p>按收益率减最大回撤排序。对照与训练不代表样本外表现。后三列为 USDT 静态压力估算，不是重新成交。区块 P5 为每组 5 笔、1000 次循环抽样的净利润第 5 百分位。</p>']
    rows = [['窗口','策略','笔数','收益率','最大回撤','夏普','单边加5bp','去前三盈利单','区块P5']]
    for folder in sorted(path.parent for path in run.glob('*/command.json')):
        ranking = results(folder)
        data = ranking[0][1]
        title = {'compare':'对照','train':'训练','test':'样本外'}[folder.name.split('-')[0]]
        page.append(f"<section><h2>{title} · {data['backtest_start'][:10]} → {data['backtest_end'][:10]}</h2>")
        warnings = {line.split('WARNING - ')[-1] for line in (folder / 'run.log').read_text(encoding='utf8',errors='replace').splitlines() if 'WARNING - ' in line}
        page.extend(f'<small>{escape(message)}</small><br>' for message in sorted(warnings))
        page.append('<table><tr>' + ''.join(f'<th>{key}</th>' for key in rows[0][1:]) + '</tr>')
        details = []
        for name, data in ranking:
            trades = data['trades']
            if name == 'ScalpBaseline':
                for trade in trades:
                    expected = 'scalp_mr_short' if trade['is_short'] else 'scalp_mr_long'
                    if trade['enter_tag'] != expected:
                        raise ValueError(f'Unexpected SCALP trade: {trade["enter_tag"]}')
                wins = sum(t['profit_abs'] > 0 for t in trades)
                win_rate = f'{wins / len(trades):.2%}' if trades else '—'
                details.append(f'<p>SCALP 基准 · 盈利 {wins} 笔 · 胜率 {win_rate} · 回撤按闭仓计算</p>')
            row = [name, len(trades), f"{data['profit_total']:.2%}", f"{data['max_drawdown_account']:.2%}", f"{data['sharpe']:.2f}", *[f'{value:.2f}' for value in stress(trades)]]
            rows.append([folder.name, *row])
            page.append('<tr>' + ''.join(f'<td>{escape(str(value))}</td>' for value in row) + '</tr>')
            groups = defaultdict(list)
            for trade in trades:
                for key in (trade['pair'], '空' if trade['is_short'] else '多', trade['enter_tag'] or '未标记'):
                    groups[key].append(trade['profit_abs'])
            details.append(f'<details><summary>{escape(name)} · 按标的 / 方向 / 入场标签拆解</summary>')
            details.extend(f'{escape(key)} · {len(values)} 笔 · {sum(values):+.2f} USDT<br>' for key, values in groups.items())
            details.append('</details>')
            # Monthly breakdown table (mandatory standard for Quant Lab)
            start_bal = float(data.get('starting_balance', config['dry_run_wallet']))
            by_month = defaultdict(list)
            for trade in sorted(trades, key=lambda t: t['close_date']):
                by_month[trade['close_date'][:7]].append(trade)
            total_pnl = sum(t['profit_abs'] for t in trades)
            eq = start_bal
            m_rows = []
            pos_m = 0
            best_m = ('-', 0.0, 0.0)
            for ym in sorted(by_month):
                mt = by_month[ym]
                s_eq, peak, m_dd = eq, eq, 0.0
                wins = 0
                for t in mt:
                    eq += t['profit_abs']
                    if eq > peak:
                        peak = eq
                    if peak > 0:
                        m_dd = max(m_dd, (peak - eq) / peak * 100)
                    if t['profit_abs'] > 0:
                        wins += 1
                m_pnl = eq - s_eq
                m_ret = (m_pnl / s_eq * 100) if s_eq > 0 else 0.0
                share = (m_pnl / total_pnl * 100) if total_pnl > 0 else 0.0
                if m_pnl > 0:
                    pos_m += 1
                if m_pnl > best_m[1]:
                    best_m = (ym, m_pnl, share)
                m_rows.append(
                    f'<tr><td>{escape(ym)}</td><td>{s_eq:.2f}</td><td>{eq:.2f}</td>'
                    f'<td>{m_pnl:+.2f}</td><td>{m_ret:+.2f}%</td><td>{len(mt)}</td>'
                    f'<td>{wins / len(mt):.1%}</td><td>{m_dd:.2f}%</td><td>{share:.1f}%</td></tr>'
                )
            if m_rows:
                ex_best = total_pnl - best_m[1]
                details.append(
                    f'<details open><summary>{escape(name)} · 按月分段收益拆解（盈利月 {pos_m}/{len(m_rows)} · '
                    f'最强月 {escape(best_m[0])} 占比 {best_m[2]:.1f}% · 去最强月净利 {ex_best:+.2f} U）</summary>'
                    '<table><tr><th>月份</th><th>期初净值</th><th>期末净值</th><th>月盈亏(U)</th>'
                    '<th>月收益率</th><th>笔数</th><th>胜率</th><th>月内最大回撤</th><th>盈利占比</th></tr>'
                    + ''.join(m_rows) + '</table></details>'
                )
        page.extend(['</table><br>', *details, '</section>'])
    with (run / 'summary.csv').open('w', encoding='utf-8-sig', newline='') as output:
        csv.writer(output).writerows(rows)
    for file in [run / 'report.html', run.parent.parent / 'latest.html']:
        file.write_text('\n'.join(page), encoding='utf8')
    print(run / 'report.html')


if __name__ == '__main__':
    render(Path(sys.argv[1]).resolve())
