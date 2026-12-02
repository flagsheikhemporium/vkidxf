# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"""Stop comparisons for lab-only SCALP backtests. No live configuration."""
from variants import ScalpBaseline


class Trail100(ScalpBaseline):
    distance = 0.01

    def custom_stoploss(self, pair, trade, current_time, current_rate, current_profit, after_fill, **kwargs):
        return -self.distance * trade.leverage


class Trail150(Trail100):
    distance = 0.015


class Trail200(Trail100):
    distance = 0.02


class Fixed100(ScalpBaseline):
    # Once at entry fill, then leave the absolute stop unchanged. SCALP never adds.
    distance = 0.01

    def entry_distance(self, pair, trade):
        return self.distance

    def custom_stoploss(self, pair, trade, current_time, current_rate, current_profit, after_fill, **kwargs):
        if not after_fill:
            return None
        return -self.entry_distance(pair, trade) * trade.leverage


class Fixed150(Fixed100):
    distance = 0.015


class Fixed200(Fixed100):
    distance = 0.02


class Fixed250(Fixed100):
    distance = 0.025


class Atr150(Fixed100):
    multiple = 1.5
    bars = 0

    def entry_distance(self, pair, trade):
        frame, _ = self.dp.get_analyzed_dataframe(pair, self.timeframe)
        # Restrict all features to fully closed pre-entry candles, including the signal.
        history = frame.loc[frame['date'] < trade.open_date_utc]
        atr = float(history['atr'].iloc[-1])
        price = trade.open_rate
        if self.bars:
            window = history.tail(self.bars)
            edge = window.high.max() - price if trade.is_short else price - window.low.min()
            distance = max(0.0, edge) + 0.1 * atr
        else:
            distance = self.multiple * atr
        # Same maximum *initial* distance as baseline, also for outlier signal bars.
        if not (distance > 0):
            raise ValueError('Missing or invalid ATR before SCALP fill')
        return min(distance / price, 0.025)


class Atr200(Atr150):
    multiple = 2.0


class Structure6(Atr150):
    bars = 6


class Signal1(Atr150):
    bars = 1
