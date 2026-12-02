# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""SCALP take-profit experiment, using the verified Fixed250 archive."""
import argparse
import json
from datetime import datetime
from pathlib import Path

from experiment2 import write_csv
from lab import backtest, prepare
from report import results

MODELS = ['Fixed250', 'Target080', 'Target100', 'Target150', 'ScaleOut',
          'FeeBreakEven', 'AtrTakeProfit', 'DualEma']
WINDOWS = ['compare', 'first', 'second']


def replay(source, run):
    old, new = [json.loads((p / 'manifest.json').read_text()) for p in (source, run)]
    if old['image'] != new['image'] or any(new['hashes'].get(k) != v for k, v in old['hashes'].items()):
        raise ValueError('Baseline data, strategy, config or image differs')
    for label in WINDOWS:
        ref = dict(results(source / label))['Fixed250']
        if not (run / label).exists():
            left, right = [datetime.fromisoformat(ref[k][:10]) for k in ('backtest_start','backtest_end')]
            backtest(run, new['image'], left, right, label, MODELS)
        stats = dict(results(run / label))
        if set(stats) != set(MODELS) or ref['trades'] != stats['Fixed250']['trades']:
            raise ValueError(f'{label}: replay mismatch')
        print(label, 'verified', len(ref['trades']), flush=True)


def execute(source):
    config = json.loads((source / 'config.json').read_text())
    run, _ = prepare(config['exchange']['name'], True, source / 'data', profit_study=True)
    print(run, flush=True)
    replay(source, run)
    return run


def record(name, trade):
    orders = trade['orders']
    entry = orders[0]
    exits = orders[1:]
    expected = 'scalp_mr_short' if trade['is_short'] else 'scalp_mr_long'
    if (trade['is_open'] or trade['enter_tag'] != expected or not entry['ft_is_entry']
            or any(o['ft_is_entry'] for o in exits) or len(exits) not in (1, 2)
            or abs(sum(o['amount'] for o in exits) - entry['amount']) > 1e-8):
        raise ValueError(f'{name}: unexpected entry, exit or size')
    partial = len(exits) == 2
    if partial and (name != 'ScaleOut' or exits[0]['ft_order_tag'] != 'ema_half'):
        raise ValueError('Unexpected partial exit')
    if name not in ('AtrTakeProfit', 'FeeBreakEven'):
        stop = trade['stop_loss_abs']/trade['open_rate']
        if abs(stop - (1.025 if trade['is_short'] else .975)) > .00025:
            raise ValueError('Fixed stop moved')
    return dict(coin=trade['pair'].split('/')[0], side='SHORT' if trade['is_short'] else 'LONG',
                opened=trade['open_date'][:16], closed=trade['close_date'][:16],
                minutes=trade['trade_duration'], entry=trade['open_rate'],
                partial_pct=100*exits[0]['amount']/entry['amount'] if partial else 0,
                partial_price=exits[0]['safe_price'] if partial else None,
                last_price=exits[-1]['safe_price'], reason=trade['exit_reason'], net=trade['profit_abs'])


def analyze(source, run):
    summary, trades = [], []
    for label in WINDOWS:
        folder = run / label
        log = (folder / 'run.log').read_text(encoding='utf8', errors='replace')
        if 'ERROR - ' in log or 'Traceback (most recent call last)' in log:
            raise ValueError(f'Check {label} logs')
        stats = dict(results(folder))
        ref = dict(results(source / label))['Fixed250']
        if set(stats) != set(MODELS) or stats['Fixed250']['trades'] != ref['trades']:
            raise ValueError('Incomplete or different baseline')
        for i, name in enumerate(MODELS, 1):
            model = f'T{i:02d}'
            data = stats[name]
            rows = [record(name, t) for t in data['trades']]
            net = sum(t['net'] for t in rows)
            if not rows or abs(net-data['profit_total_abs']) > 1e-4:
                raise ValueError(f'{name}: empty sample or inconsistent net P&L')
            summary.append(dict(window=label, model=model, strategy=name, start=data['backtest_start'][:10],
                                end=data['backtest_end'][:10], n=len(rows), win_pct=100*data['wins']/len(rows),
                                net=net, return_pct=100*data['profit_total'], closed_dd=100*data['max_drawdown_account'],
                                wallet_dd=100*data['wallet_stats']['max_drawdown_account'], pf=data['profit_factor'],
                                sharpe=data['sharpe'], avg_hours=sum(t['minutes'] for t in rows)/60/len(rows),
                                partial=sum(t['partial_pct']>0 for t in rows),
                                timeout=sum(t['reason']=='mr_timeout_24h' for t in rows),
                                short_net=sum(t['net'] for t in rows if t['side']=='SHORT'),
                                long_net=sum(t['net'] for t in rows if t['side']=='LONG')))
            if label == 'compare':
                trades.extend(dict(model=model, **t) for t in rows)
    write_csv(run / 'profit-comparison.csv', summary)
    write_csv(run / 'profit-trades.csv', trades)
    template = Path(__file__).with_suffix('.html').read_text(encoding='utf8')
    config = json.loads((run / 'config.json').read_text())
    payload = json.dumps(dict(summary=summary, trades=trades, config=config), allow_nan=False).replace('<', r'\u003c')
    out = run / 'experiment3.html'
    out.write_text(template.replace('/*LAB_DATA*/', payload), encoding='utf8')
    print(out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Experiment 2 directory')
    parser.add_argument('--reuse', type=Path, help='Rebuild reports from existing experiment 3 results offline')
    args = parser.parse_args()
    analyze(args.source, args.reuse or execute(args.source))
