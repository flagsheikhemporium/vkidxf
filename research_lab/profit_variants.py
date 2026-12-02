"""Lab-only exit rules. All use the experiment 2 entry-anchored initial stop."""
from datetime import timedelta

from freqtrade.strategy import stoploss_from_absolute
from stop_variants import Fixed250


class Target080(Fixed250):
    threshold = .008
    slow = False

    def custom_exit(self, pair, trade, current_time, current_rate, current_profit, **kwargs):
        reason = super().custom_exit(pair, trade, current_time, current_rate, current_profit, **kwargs)
        if reason != 'mr_tp_mid':
            return reason
        if current_profit / trade.leverage < self.threshold:
            return None
        if self.slow:
            frame, _ = self.dp.get_analyzed_dataframe(pair, self.timeframe)
            slow = frame.iloc[-1]['ema20_1h']
            if not (current_rate <= slow if trade.is_short else current_rate >= slow):
                return None
        return reason


class Target100(Target080):
    threshold = .010


class Target150(Target080):
    threshold = .015


class DualEma(Target080):
    threshold = .005
    slow = True


class ScaleOut(Target100):
    def adjust_trade_position(self, trade, current_time, current_rate, current_profit,
                              min_stake, max_stake, **kwargs):
        if trade.nr_of_successful_exits or current_profit / trade.leverage >= self.threshold:
            return None
        reason = Fixed250.custom_exit(self, trade.pair, trade, current_time, current_rate, current_profit)
        half = trade.stake_amount / 2
        if reason == 'mr_tp_mid' and half >= (min_stake or 0):
            return -half, 'ema_half'
        return None

    def custom_stoploss(self, pair, trade, current_time, current_rate, current_profit, after_fill, **kwargs):
        # A partial exit also causes after_fill. Do not re-anchor to that price.
        if trade.nr_of_successful_exits:
            return None
        return super().custom_stoploss(pair, trade, current_time, current_rate, current_profit, after_fill)


class FeeBreakEven(Fixed250):
    atr_multiple = None

    def custom_stoploss(self, pair, trade, current_time, current_rate, current_profit, after_fill, **kwargs):
        if after_fill:
            return super().custom_stoploss(pair, trade, current_time, current_rate, current_profit, True)
        frame, _ = self.dp.get_analyzed_dataframe(pair, self.timeframe)
        if frame.empty:
            return None
        bar = frame.iloc[-1]
        if bar.date < trade.open_date_utc or bar.date + timedelta(minutes=15) > current_time:
            return None
        sign = -1 if trade.is_short else 1
        if sign * (bar.close / trade.open_rate - 1) < .005 - 1e-12:
            return None
        if self.atr_multiple:
            target = bar.close - sign * self.atr_multiple * bar.atr
        else:
            target = trade.open_rate * (1 + sign * trade.fee_open) / (1 - sign * trade.fee_close)
        return stoploss_from_absolute(target, current_rate, is_short=trade.is_short, leverage=trade.leverage)


class AtrTakeProfit(FeeBreakEven):
    atr_multiple = 1.5

    def custom_exit(self, pair, trade, current_time, current_rate, current_profit, **kwargs):
        if current_time - trade.open_date_utc >= timedelta(hours=24):
            return 'mr_timeout_24h'
        return None
