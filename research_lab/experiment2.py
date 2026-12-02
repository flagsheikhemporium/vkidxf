# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"""Run experiment 2 in a fresh lab directory using the baseline snapshot."""
import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path

from lab import prepare, backtest
from report import results

MODELS = ['ScalpBaseline', 'Trail100', 'Trail150', 'Trail200', 'Fixed100',
          'Fixed150', 'Fixed200', 'Fixed250', 'Atr150', 'Atr200', 'Structure6', 'Signal1']


def run_study(source):
    original = results(source / 'compare')
    if [name for name, _ in original] != ['ScalpBaseline']:
        raise ValueError('Expected the run directory from lab.py --scalp')
    baseline = original[0][1]
    start, end = [datetime.fromisoformat(baseline[key][:10]) for key in ('backtest_start', 'backtest_end')]
    config = json.loads((source / 'config.json').read_text())
    run, image = prepare(config['exchange']['name'], True, source / 'data', stop_study=True)
    print(run, flush=True)
    old, new = [json.loads((d / 'manifest.json').read_text()) for d in (source, run)]
    if old['image'] != image or any(new['hashes'].get(k) != v for k, v in old['hashes'].items()):
        raise ValueError('Image, strategy, data or config differs from the selected baseline')
    backtest(run, image, start, end, 'compare', MODELS)
    split_runs(run, image, start, end)
    return run


def split_runs(run, image, start, end):
    middle = start + timedelta(days=(end-start).days // 2)
    if middle > start:
        for label, left, right in [('first', start, middle), ('second', middle, end)]:
            backtest(run, image, left, right, label, ['ScalpBaseline', 'Fixed250'])


def load_candles(run):
    # Use the pinned lab image for Feather support. No network or trading directory.
    import subprocess
    image = json.loads((run / 'manifest.json').read_text())['image']
    code = '''
from pathlib import Path
import pandas as pd, json
out = {}
for f in Path('/data').glob('*/futures/*-15m-futures.feather'):
    df = pd.read_feather(f)
    if df.date.duplicated().any():
        raise ValueError(f'Duplicate candle in {f}')
    out[f.name.split('_')[0]] = [[int(t.timestamp()*1000),o,h,l] for t,o,h,l in df[['date','open','high','low']].itertuples(index=False)]
print(json.dumps(out, allow_nan=False))
'''
    output = subprocess.check_output(['docker', 'run', '--rm', '--network', 'none', '-v',
                                      f'{run.resolve() / "data"}:/data:ro', '--entrypoint', 'python', image, '-c', code])
    return {symbol: {t: (o, h, l) for t, o, h, l in rows} for symbol, rows in json.loads(output).items()}


def excursion(t, candles):
    """Unlevered price moves in percent; never use post-close highs or lows."""
    entry, exit_price = t['open_rate'], t['close_rate']
    start, end = t['open_timestamp'], t['close_timestamp']
    step = 900_000
    if end < start or start % step or end % step or abs(candles[start][0] / entry - 1) > 1e-7:
        raise ValueError('Expected 15m entry at open and aligned timestamps')
    side = -1 if t['is_short'] else 1
    prices = [entry, exit_price]
    for ts in range(start, end, step):
        _, high, low = candles[ts]
        prices.extend([high, low])
    moves = [side * (p / entry - 1) * 100 for p in prices]
    return dict(mfe_pct=max(moves), mae_pct=min(moves), gross_pct=moves[1], giveback_pp=max(moves)-moves[1])


def verify(name, t):
    expected = 'scalp_mr_short' if t['is_short'] else 'scalp_mr_long'
    if t['enter_tag'] != expected or len(t['orders']) != 2 or t['is_open']:
        raise ValueError(f'{name}: expected one closed, unscaled SCALP trade')
    ratio = abs(t['stop_loss_ratio'] / t['leverage'])
    if not (0 < ratio <= 0.02500001):
        raise ValueError(f'{name}: unexpected stop distance')
    if name.startswith(('Fixed', 'Trail')) and abs(ratio - int(name[-3:])/10000) > 1e-8:
        raise ValueError(f'{name}: wrong percentage')
    if not name.startswith('Trail') and name != 'ScalpBaseline':
        signed = 1 if t['is_short'] else -1
        if abs(t['stop_loss_abs']/t['open_rate'] - (1 + signed*ratio)) > .00025:
            raise ValueError(f'{name}: stop drifted away from the entry anchor')


def summarize(name, data):
    trades = data['trades']
    for t in trades:
        verify(name, t)
    return dict(model=name, start=data['backtest_start'][:10], end=data['backtest_end'][:10],
                count=len(trades), wins=data['wins'], win_pct=100*data['wins']/len(trades) if trades else None,
                net_usdt=data['profit_total_abs'], return_pct=data['profit_total']*100,
                closed_dd_pct=data['max_drawdown_account']*100,
                wallet_dd_pct=data['wallet_stats']['max_drawdown_account']*100,
                worst_usdt=min((t['profit_abs'] for t in trades), default=None),
                sharpe=data['sharpe'], long_usdt=sum(t['profit_abs'] for t in trades if not t['is_short']),
                short_usdt=sum(t['profit_abs'] for t in trades if t['is_short']))


def trade_rows(name, data, candles):
    rows = []
    for t in sorted(data['trades'], key=lambda x: (x['open_timestamp'], x['pair'])):
        coin = t['pair'].split('/')[0]
        rows.append(dict(model=name, coin=coin, side='SHORT' if t['is_short'] else 'LONG',
                         open_utc=t['open_date'][:16], close_utc=t['close_date'][:16],
                         minutes=t['trade_duration'], entry=t['open_rate'], exit=t['close_rate'],
                         **excursion(t, candles[coin]), net_usdt=t['profit_abs'], reason=t['exit_reason']))
    return rows


def compare_entries(base, fixed):
    def key(t):
        return t['coin'], t['side'], t['open_utc'], t['entry']
    by_entry = {key(t): t for t in fixed}
    if len(by_entry) != len(fixed):
        raise ValueError('Non-unique fixed entries')
    return [dict(t, fixed_usdt=by_entry.get(key(t), {}).get('net_usdt'),
                 fixed_exit=by_entry.get(key(t), {}).get('reason')) for t in base]


def write_csv(path, rows):
    import csv
    with path.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def analyze(source, run):
    testing = dict(results(run / 'compare'))
    if set(testing) != set(MODELS):
        raise ValueError('Expected all stop variants')
    if testing['ScalpBaseline']['trades'] != dict(results(source / 'compare'))['ScalpBaseline']['trades']:
        raise ValueError('Baseline replay did not match the archived trades')
    if not testing['ScalpBaseline']['trades']:
        raise ValueError('No baseline trades in window')
    tables = {}
    for window in ('compare', 'first', 'second'):
        if not (run / window).exists():
            continue
        log = (run / window / 'run.log').read_text(encoding='utf8', errors='replace')
        if 'ERROR - ' in log or 'Traceback (most recent call last)' in log:
            raise ValueError(f'Inspect strategy errors in {window}/run.log')
        tables[window] = sorted([summarize(n, s) for n, s in results(run / window)],
                                key=lambda r: -r['return_pct'])
    candles = load_candles(run)
    rows = {n: trade_rows(n, s, candles) for n, s in testing.items()}
    paired = compare_entries(rows['ScalpBaseline'], rows['Fixed250'])
    write_csv(run / 'baseline-paths.csv', paired)
    write_csv(run / 'all-paths.csv', [t for trades in rows.values() for t in trades])
    write_csv(run / 'stop-comparison.csv', [dict(window=w, **s) for w in tables for s in tables[w]])
    return dict(tables=tables, paired=paired, fixed=rows['Fixed250'],
                config=json.loads((run / 'config.json').read_text()))


def render(source, run):
    payload = analyze(source, run)
    template = Path(__file__).with_suffix('.html').read_text(encoding='utf8')
    encoded = json.dumps(payload, allow_nan=False, ensure_ascii=False).replace('<', r'\u003c')
    out = run / 'experiment2.html'
    out.write_text(template.replace('/*LAB_DATA*/', encoded), encoding='utf8')
    print(out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baseline', type=Path, help='Directory produced by lab.py --scalp')
    parser.add_argument('--reuse', type=Path, help='Rebuild from an existing experiment 2 run')
    args = parser.parse_args()
    render(args.baseline, args.reuse or run_study(args.baseline))
