# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import unittest
from unittest.mock import Mock

import pandas as pd
from variants import ScalpBaseline
from HumanBiasExecutionStrategy import HumanBiasExecutionStrategy


class TestScalp(unittest.TestCase):
    def setUp(self):
        self.frame = pd.DataFrame(dict(
            high=[111, 106], low=[96, 89], open=[102, 98], close=[100, 100],
            rsi=[68, 32], adx_1h=34, volume=1, bb_upper_25=110, bb_lower_25=90,
            ema20_4h=[99, 101], ema52_4h=100, ema20_1d=[101, 98]))
        self.strategy = object.__new__(ScalpBaseline)

    def signals(self):
        return self.strategy.populate_entry_trend(self.frame.copy(), {'pair': 'BTC/USDT:USDT'})

    def test_both_directions_and_live_parity(self):
        tags = self.signals().enter_tag.tolist()
        self.assertEqual(tags, ['scalp_mr_short', 'scalp_mr_long'])
        self.strategy._is_backtest = Mock(return_value=False)
        for index, side in enumerate(['SHORT', 'LONG']):
            self.strategy._get_pair_config = Mock(return_value=dict(mode='SCALP', bias=side))
            live = HumanBiasExecutionStrategy.populate_entry_trend(
                self.strategy, self.frame.copy(), {'pair': 'BTC/USDT:USDT'})
            self.assertEqual(live.enter_tag.dropna().tolist(), [tags[index]])

    def test_neutral_and_filters(self):
        self.frame.loc[0, 'volume'] = 0
        self.frame.loc[1, 'adx_1h'] = 35
        self.assertFalse(self.signals().enter_tag.notna().any())
        self.frame['volume'] = 1
        self.frame['adx_1h'] = 20
        self.frame['ema20_4h'] = 100
        self.assertFalse(self.signals().enter_tag.notna().any())

    def test_previous_candle_confirmation(self):
        self.frame.loc[0, ['low', 'rsi']] = [89, 30]
        self.frame.loc[1, ['low', 'rsi']] = [97, 40]
        self.assertEqual(self.signals().enter_tag.dropna().tolist(), ['scalp_mr_long'])
