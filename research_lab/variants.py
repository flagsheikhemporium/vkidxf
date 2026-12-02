# 📡 Signals → https://194-242-56-10.sslip.io/m/gh
from HumanBiasExecutionStrategy import HumanBiasExecutionStrategy
from freqtrade.strategy import informative


class NoTilt(HumanBiasExecutionStrategy):
    def _get_eth_btc_tilt(self, pair, side, current_time):
        return 1.0


class FreshTilt(HumanBiasExecutionStrategy):
    def _get_eth_btc_tilt(self, pair, side, current_time):
        self._ratio_cache = None
        return super()._get_eth_btc_tilt(pair, side, current_time)


class TrendER(HumanBiasExecutionStrategy):
    @informative('4h')
    def populate_indicators_4h(self, dataframe, metadata):
        frame = super().populate_indicators_4h(dataframe, metadata)
        close = frame['close']
        path = close.diff().abs().rolling(20).sum()
        frame['efficiency'] = close.diff(20).abs().div(path.where(path > 0)).fillna(0)
        return frame

    def populate_entry_trend(self, dataframe, metadata):
        frame = super().populate_entry_trend(dataframe, metadata)
        trend = ~frame['enter_tag'].str.startswith('range_box_', na=False)
        frame.loc[trend & (frame['efficiency_4h'].fillna(0) < 0.25), ['enter_long', 'enter_short']] = 0
        return frame


class ScalpBaseline(HumanBiasExecutionStrategy):
    """Use mechanical direction masks with only the production SCALP entries."""

    def populate_entry_trend(self, dataframe, metadata):
        return self._scalp_entries(dataframe, *self._mechanical_directions(dataframe))
