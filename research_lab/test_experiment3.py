import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pandas as pd
from profit_variants import (AtrTakeProfit, DualEma, FeeBreakEven, ScaleOut,
                             Target080, Target100, Target150)


class TestProfit(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 10, 3, tzinfo=timezone.utc)
        self.t = SimpleNamespace(is_short=False, pair='BTC', leverage=10, enter_tag='scalp_mr_long',
                                 open_date_utc=self.now-timedelta(hours=1), open_rate=100,
                                 stake_amount=50, nr_of_successful_exits=0, fee_open=.0005, fee_close=.0005)
        self.frame = pd.DataFrame([dict(date=self.now-timedelta(minutes=15), ema20=100,
                                        ema20_1h=103, close=101, atr=1)])

    def strategy(self, kind):
        s = object.__new__(kind)
        s.dp = Mock()
        s.dp.runmode.value = 'backtest'
        s.dp.get_analyzed_dataframe.return_value = self.frame, None
        return s

    def test_targets(self):
        for kind, threshold in [(Target080, .08), (Target100, .10), (Target150, .15)]:
            s = self.strategy(kind)
            self.assertIsNone(s.custom_exit('BTC', self.t, self.now, 102, threshold-.001))
            self.assertEqual(s.custom_exit('BTC', self.t, self.now, 102, threshold), 'mr_tp_mid')
            self.assertIsNone(s.custom_exit('BTC', self.t, self.now, 99, threshold))

    def test_dual(self):
        s = self.strategy(DualEma)
        self.assertIsNone(s.custom_exit('BTC', self.t, self.now, 102, .1))
        self.assertEqual(s.custom_exit('BTC', self.t, self.now, 104, .1), 'mr_tp_mid')
        self.t.is_short = True
        self.assertEqual(s.custom_exit('BTC', self.t, self.now, 98, .1), 'mr_tp_mid')

    def test_scale_once(self):
        s = self.strategy(ScaleOut)
        self.assertEqual(s.adjust_trade_position(self.t,self.now,101,.07,1,100), (-25,'ema_half'))
        self.assertIsNone(s.adjust_trade_position(self.t,self.now,101,.12,1,100))
        self.t.nr_of_successful_exits = 1
        self.assertIsNone(s.adjust_trade_position(self.t,self.now,101,.07,1,100))
        self.assertIsNone(s.custom_stoploss('BTC',self.t,self.now,101,.07,True))

    def test_closed_candle_only(self):
        for kind in [FeeBreakEven, AtrTakeProfit]:
            s = self.strategy(kind)
            self.assertEqual(s.custom_stoploss('BTC',self.t,self.now,100,0,True), -.25)
            self.assertIsNone(s.custom_stoploss('BTC',self.t,self.now-timedelta(seconds=1),102,.1,False))
            self.assertGreater(s.custom_stoploss('BTC',self.t,self.now,102,.1,False), 0)

    def test_time_limit(self):
        self.t.open_date_utc = self.now - timedelta(hours=24)
        for kind in [Target080,Target100,Target150,ScaleOut,FeeBreakEven,AtrTakeProfit,DualEma]:
            s = self.strategy(kind)
            self.assertEqual(s.custom_exit('BTC',self.t,self.now,100,0), 'mr_timeout_24h')
