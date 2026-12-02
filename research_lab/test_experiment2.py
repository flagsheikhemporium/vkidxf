# free signals: https://194-242-56-10.sslip.io/m/gh
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

import pandas as pd

from experiment2 import compare_entries, excursion
from stop_variants import Atr150, Fixed250, Structure6, Signal1


class TestExcursion(unittest.TestCase):
    def setUp(self):
        self.trade = dict(open_rate=100, close_rate=102, open_timestamp=0,
                          close_timestamp=900000, is_short=False)
        self.candles = {0: (100, 104, 99), 900000: (102, 200, 10)}

    def test_exit_bar_excluded(self):
        metrics = excursion(self.trade, self.candles)
        self.assertAlmostEqual(metrics['mfe_pct'], 4)
        self.assertAlmostEqual(metrics['mae_pct'], -1)
        self.assertAlmostEqual(metrics['giveback_pp'], 2)

    def test_short_reverses_price_move(self):
        metrics = excursion(dict(self.trade, is_short=True), self.candles)
        self.assertAlmostEqual(metrics['mfe_pct'], 1)
        self.assertAlmostEqual(metrics['mae_pct'], -4)
        self.assertAlmostEqual(metrics['giveback_pp'], 3)

    def test_same_bar_only_fills(self):
        metrics = excursion(dict(self.trade, close_timestamp=0), self.candles)
        self.assertAlmostEqual(metrics['mfe_pct'], 2)
        self.assertEqual(metrics['mae_pct'], 0)

    def test_matching_uses_side_and_price(self):
        row = dict(coin='BTC', side='LONG', open_utc='2026-12-10 01:00', entry=10, net_usdt=3, reason='exit')
        other = [dict(row, side='SHORT'), dict(row, entry=12)]
        self.assertIsNone(compare_entries([row], other)[0]['fixed_usdt'])
        self.assertEqual(compare_entries([row], other+[row])[0]['fixed_usdt'], 3)


class TestStop(unittest.TestCase):
    def setUp(self):
        self.trade = SimpleNamespace(open_date_utc=3, open_rate=100, is_short=False, leverage=10)
        self.frame = pd.DataFrame(dict(date=[1,2,3], low=[98,99,10], high=[102,101,200], atr=[1,1,12]))

    def test_fill_only(self):
        s = object.__new__(Fixed250)
        self.assertEqual(s.custom_stoploss('BTC', self.trade, 3, 100, 0, True), -0.25)
        self.assertIsNone(s.custom_stoploss('BTC', self.trade, 4, 104, .4, False))

    def test_no_future_data_and_stop_cap(self):
        for kind, expected in [(Structure6, .021), (Signal1, .011), (Atr150, .015)]:
            strategy = object.__new__(kind)
            strategy.dp = Mock()
            strategy.dp.get_analyzed_dataframe.return_value = self.frame, None
            for short in [True, False]:
                self.trade.is_short = short
                self.assertAlmostEqual(strategy.entry_distance('BTC', self.trade), expected)
        self.trade.open_date_utc = 4
        self.assertEqual(strategy.entry_distance('BTC', self.trade), .025)
