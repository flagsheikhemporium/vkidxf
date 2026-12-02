# free signals: https://194-242-56-10.sslip.io/m/gh
"""Post-hoc constant size control; same signals, exits and baseline risk scaling."""
from risk_variants import RiskOverlay


class G09(RiskOverlay):
    def factor(self,pair,now,side,adding):
        return .5
