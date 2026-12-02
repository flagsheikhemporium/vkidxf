// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import React from 'react';
import type { OpenTrade } from '../types';
import { fmtPrice, inferModeFromTag } from '../utils/format';

interface RiskBarProps {
  trade: OpenTrade;
}

/**
 * Visual Risk Bar per MOBILE_APP_SPEC Section 3 (Tab 1):
 * [Exchange SL] <--- [Entry] ---> [Current] ---> [BE +2% / +3.5%]
 * Normalized so left (0%) = SL risk boundary, ~35% = Entry, right (100%) = BE/TP lock threshold.
 */
export const RiskBar: React.FC<RiskBarProps> = ({ trade }) => {
  const entry = trade.open_rate;
  const current = trade.current_rate;
  const isShort = trade.is_short;
  const mode = inferModeFromTag(trade.enter_tag);

  // Breakeven / target move threshold (3.5% for SHORT/SWING, 2.0% for bear bounce LONG, 0.8% for SCALP)
  const bePct = mode === 'SCALP' ? 0.01 : isShort ? 0.035 : 0.025;
  const bePrice = isShort ? entry * (1 - bePct) : entry * (1 + bePct);

  const fallbackSl = isShort ? entry * 1.03 : entry * 0.97;
  const sl = trade.stop_loss_abs && trade.stop_loss_abs > 0 ? trade.stop_loss_abs : fallbackSl;

  // Signed favorable move relative to entry (positive = profit direction)
  const slDist = Math.max(entry * 0.002, isShort ? sl - entry : entry - sl);
  const slLockedProfit = isShort ? sl <= entry : sl >= entry;
  const beDist = entry * bePct;
  const favMove = isShort ? entry - current : current - entry;

  // Map onto [0, 100]: SL at 0%, Entry at 36%, BE at 100%
  const entryPos = slLockedProfit ? 12 : 36;
  let curPos: number;
  if (favMove >= 0) {
    const ratio = Math.min(1, favMove / Math.max(beDist, 1e-9));
    curPos = entryPos + ratio * (100 - entryPos);
  } else {
    const ratio = Math.min(1, Math.abs(favMove) / Math.max(slDist, 1e-9));
    curPos = Math.max(2, entryPos - ratio * entryPos);
  }

  const distToSlPct = ((isShort ? sl - current : current - sl) / Math.max(current, 1e-9)) * 100;
  const isProfit = favMove >= 0;

  return (
    <div className="mt-3 pt-2.5 border-t border-white/[0.06]">
      <div className="flex items-center justify-between text-[10px] font-num mb-1.5">
        <span className={slLockedProfit ? 'text-[#00D68F]' : 'text-[#FF4D6A]'}>
          {slLockedProfit ? '🔒 锁利止损' : 'SL'} {fmtPrice(sl)}
        </span>
        <span className="text-[#8B949E]">
          距止损{' '}
          <strong className={distToSlPct <= 1.2 ? 'text-[#F59E0B]' : 'text-[#F0F6FC]'}>
            {distToSlPct.toFixed(2)}%
          </strong>
        </span>
        <span className="text-[#22D3EE]">
          BE {fmtPrice(bePrice)}
        </span>
      </div>

      {/* Range bar */}
      <div className="relative h-2 rounded-full bg-white/[0.06] overflow-visible">
        {/* Loss zone tint */}
        <div
          className="absolute inset-y-0 left-0 rounded-l-full bg-gradient-to-r from-[#FF4D6A]/45 to-transparent"
          style={{ width: `${entryPos}%` }}
        />
        {/* Profit zone tint */}
        <div
          className="absolute inset-y-0 right-0 rounded-r-full bg-gradient-to-r from-transparent to-[#00D68F]/45"
          style={{ left: `${entryPos}%` }}
        />
        {/* Active segment from entry to current */}
        <div
          className={`absolute inset-y-0 rounded-full ${isProfit ? 'bg-[#00D68F]' : 'bg-[#FF4D6A]'}`}
          style={{
            left: `${Math.min(entryPos, curPos)}%`,
            width: `${Math.max(1.5, Math.abs(curPos - entryPos))}%`,
          }}
        />
        {/* Entry marker */}
        <div
          className="absolute -top-0.5 w-[2px] h-3 bg-white/70 rounded-full"
          style={{ left: `${entryPos}%` }}
          title={`Entry ${fmtPrice(entry)}`}
        />
        {/* Live price beacon */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[#090C10] shadow-md ${
            isProfit ? 'bg-[#00D68F] shadow-[#00D68F]/50' : 'bg-[#FF4D6A] shadow-[#FF4D6A]/50'
          }`}
          style={{ left: `${Math.min(98, Math.max(2, curPos))}%` }}
        />
      </div>
    </div>
  );
};
