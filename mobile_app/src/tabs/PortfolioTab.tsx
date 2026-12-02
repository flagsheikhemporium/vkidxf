import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Clock,
  Pause,
  Play,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
} from 'lucide-react';
import type { BalanceSummary, ConnectionHealth, OpenTrade, ClosedTrade } from '../types';
import {
  fmtDuration,
  fmtPct,
  fmtPrice,
  fmtUsdt,
  inferModeFromTag,
  labelExitReason,
  pairMeta,
} from '../utils/format';
import { RiskBar } from '../components/RiskBar';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { hapticTap } from '../services/haptics';

interface PortfolioTabProps {
  loading: boolean;
  configured: boolean;
  health: ConnectionHealth;
  balance: BalanceSummary | null;
  openTrades: OpenTrade[];
  closedTrades: ClosedTrade[];
  globalMaxLayers: number;
  onForceExit: (tradeId: number) => Promise<void>;
  onForceExitAll: () => Promise<void>;
  onTogglePause: (pause: boolean) => Promise<void>;
  onOpenSettings: () => void;
}

export const PortfolioTab: React.FC<PortfolioTabProps> = ({
  loading,
  configured,
  health,
  balance,
  openTrades,
  closedTrades,
  globalMaxLayers,
  onForceExit,
  onForceExitAll,
  onTogglePause,
  onOpenSettings,
}) => {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [pausing, setPausing] = useState(false);

  if (!configured) {
    return (
      <div className="card-obsidian p-6 text-center space-y-3 mt-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#22D3EE]/10 border border-[#22D3EE]/30 flex items-center justify-center">
          <Activity className="w-6 h-6 text-[#22D3EE]" />
        </div>
        <h2 className="text-base font-semibold">尚未配置引擎连接</h2>
        <p className="text-xs text-[#8B949E] leading-relaxed">
          请先前往「警报设置」填入你的 Freqtrade (:18080) 与方向面板 (:18081) 连接地址，或开启演示模式体验全部功能。
        </p>
        <button
          onClick={onOpenSettings}
          className="px-4 py-2.5 rounded-xl bg-[#22D3EE] text-[#090C10] text-xs font-semibold craft-transition active:scale-95"
        >
          前往配置连接
        </button>
      </div>
    );
  }

  if (loading && !balance) {
    return (
      <div className="space-y-3">
        <div className="card-obsidian p-5 space-y-4">
          <div className="h-4 w-28 rounded skeleton-shimmer" />
          <div className="h-9 w-48 rounded skeleton-shimmer" />
          <div className="h-2.5 w-full rounded-full skeleton-shimmer" />
        </div>
        {[1, 2].map((i) => (
          <div key={i} className="card-obsidian p-4 space-y-3">
            <div className="h-5 w-32 rounded skeleton-shimmer" />
            <div className="h-4 w-full rounded skeleton-shimmer" />
            <div className="h-2 w-full rounded-full skeleton-shimmer" />
          </div>
        ))}
      </div>
    );
  }

  const equity = balance?.total ?? 0;
  const unrealized = openTrades.reduce((acc, t) => acc + (t.profit_abs || 0), 0);
  const realized = balance?.closedProfitCoin ?? 0;
  const totalPnl = balance?.allProfitCoin ?? realized + unrealized;
  const totalPnlPct =
    balance && balance.startingCapital > 0 ? (totalPnl / balance.startingCapital) * 100 : 0;

  const totalNotional = openTrades.reduce(
    (acc, t) => acc + Number(t.stake_amount || 0) * Number(t.leverage || 1),
    0,
  );
  const usedLayers = equity > 0 ? totalNotional / equity : 0;
  const exposureRatio = Math.min(1, usedLayers / Math.max(1, globalMaxLayers));
  const segments = 10;
  const activeSegments = Math.round(exposureRatio * segments);

  const isPaused = health.botState.toLowerCase() === 'paused';

  return (
    <div className="space-y-3.5 pb-6">
      {/* 1. Hero Equity Card */}
      <section className="card-obsidian p-4 relative overflow-hidden">
        <div
          className="absolute -top-16 -right-16 w-44 h-44 rounded-full pointer-events-none opacity-15 blur-2xl"
          style={{ background: totalPnl >= 0 ? '#00D68F' : '#FF4D6A' }}
        />

        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8B949E] font-medium">
              Live Total Equity (USDT)
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-num tracking-tight text-[#F0F6FC]">
                {fmtUsdt(equity)}
              </span>
              <span className="text-xs font-num text-[#8B949E]">USDT</span>
            </div>
          </div>

          {/* V24a Drawdown Status Pill */}
          <div
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 border ${
              balance?.ddThrottled
                ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40'
                : 'bg-[#00D68F]/12 text-[#00D68F] border-[#00D68F]/35'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {balance?.ddThrottled ? 'DD Throttled (0.6x)' : 'Full Speed (1.0x)'}
          </div>
        </div>

        {/* PnL Metrics Row */}
        <div className="grid grid-cols-3 gap-2 mt-4">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] px-2.5 py-2">
            <div className="text-[10px] text-[#8B949E]">综合净盈亏</div>
            <div
              className={`text-xs font-semibold font-num mt-0.5 ${
                totalPnl >= 0 ? 'text-[#00D68F]' : 'text-[#FF4D6A]'
              }`}
            >
              {fmtUsdt(totalPnl, true)}U
            </div>
            <div
              className={`text-[10px] font-num ${
                totalPnlPct >= 0 ? 'text-[#00D68F]/80' : 'text-[#FF4D6A]/80'
              }`}
            >
              {fmtPct(totalPnlPct)}
            </div>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] px-2.5 py-2">
            <div className="text-[10px] text-[#8B949E]">已实现落袋</div>
            <div
              className={`text-xs font-semibold font-num mt-0.5 ${
                realized >= 0 ? 'text-[#00D68F]' : 'text-[#FF4D6A]'
              }`}
            >
              {fmtUsdt(realized, true)}U
            </div>
            <div className="text-[10px] font-num text-[#8B949E]">
              {balance?.closedTradeCount ?? 0} 笔结算
            </div>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-white/[0.05] px-2.5 py-2">
            <div className="text-[10px] text-[#8B949E]">当前未实现</div>
            <div
              className={`text-xs font-semibold font-num mt-0.5 ${
                unrealized >= 0 ? 'text-[#00D68F]' : 'text-[#FF4D6A]'
              }`}
            >
              {fmtUsdt(unrealized, true)}U
            </div>
            <div className="text-[10px] font-num text-[#8B949E]">
              回撤 {(balance?.drawdownPct ?? 0).toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Portfolio Exposure Meter (Segmented Progress Bar) */}
        <div className="mt-4 pt-3 border-t border-white/[0.06]">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[#8B949E]">组合暴露层数</span>
            <span className="font-num font-semibold text-[#F0F6FC]">
              <span
                className={
                  exposureRatio >= 0.85
                    ? 'text-[#FF4D6A]'
                    : exposureRatio >= 0.6
                      ? 'text-[#F59E0B]'
                      : 'text-[#22D3EE]'
                }
              >
                {usedLayers.toFixed(2)}
              </span>{' '}
              / {globalMaxLayers.toFixed(1)} 层
              <span className="text-[10px] text-[#8B949E] font-normal ml-1.5">
                ({fmtUsdt(totalNotional)}U)
              </span>
            </span>
          </div>
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: segments }).map((_, idx) => {
              const filled = idx < activeSegments;
              const segColor =
                idx >= 8 ? 'bg-[#FF4D6A]' : idx >= 6 ? 'bg-[#F59E0B]' : 'bg-[#22D3EE]';
              return (
                <div
                  key={idx}
                  className={`h-2 rounded-sm craft-transition ${
                    filled ? segColor : 'bg-white/[0.07]'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Engine State & Quick Pause Control */}
        <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                health.botState === 'running'
                  ? 'bg-[#00D68F] animate-pulse'
                  : isPaused
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#64748B]'
              }`}
            />
            <span className="text-[#8B949E]">引擎状态:</span>
            <span className="font-num font-medium uppercase text-[#F0F6FC]">
              {health.botState}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8B949E] font-num">
              {health.runmode}
            </span>
          </div>

          <button
            disabled={pausing}
            onClick={async () => {
              hapticTap();
              setPausing(true);
              try {
                await onTogglePause(!isPaused);
              } finally {
                setPausing(false);
              }
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 border craft-transition active:scale-95 ${
              isPaused
                ? 'bg-[#00D68F]/15 border-[#00D68F]/40 text-[#00D68F]'
                : 'bg-white/[0.04] border-white/[0.09] text-[#F0F6FC]'
            }`}
          >
            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            {isPaused ? '恢复开单' : '暂停开新单'}
          </button>
        </div>
      </section>

      {/* 2. Open Positions Section */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8B949E]">
            实时持仓 ({openTrades.length})
          </h3>
          {openTrades.length >= 2 && (
            <button
              onClick={() => {
                hapticTap();
                setEmergencyOpen((v) => !v);
              }}
              className="text-[11px] text-[#FF4D6A] flex items-center gap-1 hover:underline"
            >
              <AlertTriangle className="w-3 h-3" />
              {emergencyOpen ? '收起紧急全平' : '紧急全平'}
            </button>
          )}
        </div>

        {emergencyOpen && openTrades.length >= 2 && (
          <div className="card-obsidian p-3.5 border-[#FF4D6A]/40 bg-[#FF4D6A]/[0.05] space-y-2">
            <div className="text-xs text-[#FF4D6A] font-medium">
              紧急市价平掉全部 {openTrades.length} 笔持仓（不可撤销）
            </div>
            <SlideToConfirm
              label="向右滑到底 · 紧急全部市价平仓"
              confirmingLabel="正在全部平仓..."
              onConfirm={async () => {
                await onForceExitAll();
                setEmergencyOpen(false);
              }}
            />
          </div>
        )}

        {openTrades.length === 0 ? (
          <div className="card-obsidian p-6 text-center text-xs text-[#8B949E]">
            当前空仓等待策略信号中（15m 周期自动盯盘）
          </div>
        ) : (
          openTrades.map((trade) => {
            const meta = pairMeta(trade.pair);
            const isShort = trade.is_short;
            const mode = inferModeFromTag(trade.enter_tag);
            const notional = Number(trade.stake_amount || 0) * Number(trade.leverage || 1);
            const layers = equity > 0 ? notional / equity : 0;
            const expanded = expandedId === trade.trade_id;
            const isWin = trade.profit_abs >= 0;

            return (
              <div
                key={trade.trade_id}
                className="card-obsidian p-3.5 craft-transition hover:border-white/[0.14]"
              >
                <div
                  className="cursor-pointer"
                  onClick={() => {
                    hapticTap();
                    setExpandedId(expanded ? null : trade.trade_id);
                  }}
                >
                  {/* Card Top Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2 h-6 rounded-full"
                        style={{ backgroundColor: isShort ? '#FF4D6A' : '#00D68F' }}
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm tracking-tight">{meta.symbol}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              isShort
                                ? 'bg-[#FF4D6A]/15 text-[#FF4D6A]'
                                : 'bg-[#00D68F]/15 text-[#00D68F]'
                            }`}
                          >
                            {isShort ? 'SHORT' : 'LONG'}
                          </span>
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                              mode === 'SCALP'
                                ? 'bg-[#A855F7]/15 text-[#A855F7]'
                                : 'bg-[#22D3EE]/12 text-[#22D3EE]'
                            }`}
                          >
                            {mode}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#8B949E] font-num mt-0.5">
                          #{trade.trade_id} · {trade.leverage}x · {layers.toFixed(2)}层 ({fmtUsdt(notional)}U)
                        </div>
                      </div>
                    </div>

                    {/* PnL Right Column */}
                    <div className="text-right">
                      <div
                        className={`text-sm font-bold font-num ${
                          isWin ? 'text-[#00D68F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {fmtPct(trade.profit_pct)}
                      </div>
                      <div
                        className={`text-[11px] font-num ${
                          isWin ? 'text-[#00D68F]/85' : 'text-[#FF4D6A]/85'
                        }`}
                      >
                        {fmtUsdt(trade.profit_abs, true)} USDT
                      </div>
                    </div>
                  </div>

                  {/* Price Row */}
                  <div className="grid grid-cols-3 gap-2 mt-3 text-[11px]">
                    <div>
                      <div className="text-[10px] text-[#8B949E]">入场均价</div>
                      <div className="font-num font-medium mt-0.5">{fmtPrice(trade.open_rate)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#8B949E]">实时标记价</div>
                      <div className="font-num font-semibold mt-0.5 text-[#F0F6FC]">
                        {fmtPrice(trade.current_rate)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-[#8B949E]">保证金 / 时长</div>
                      <div className="font-num text-[#8B949E] mt-0.5">
                        {fmtUsdt(trade.stake_amount)}U · {fmtDuration(trade.open_date)}
                      </div>
                    </div>
                  </div>

                  {/* Visual Risk Bar */}
                  <RiskBar trade={trade} />
                </div>

                {/* Expanded Details + Slide-to-Confirm Force Exit */}
                {expanded && (
                  <div className="mt-3 pt-3 border-t border-white/[0.07] space-y-3">
                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-white/[0.02] rounded-xl p-2.5 border border-white/[0.05]">
                      <div>
                        <span className="text-[#8B949E]">信号标签: </span>
                        <span className="font-num text-[#22D3EE]">{trade.enter_tag || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[#8B949E]">已加仓次数: </span>
                        <span className="font-num">
                          {Math.max(0, (trade.nr_of_successful_entries || 1) - 1)} 次
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-[#8B949E]">开仓时间 (UTC): </span>
                        <span className="font-num">{trade.open_date}</span>
                      </div>
                    </div>

                    <SlideToConfirm
                      label={`右滑确认 · 市价平仓 ${meta.symbol} (#${trade.trade_id})`}
                      confirmingLabel="正在提交市价平仓..."
                      onConfirm={async () => {
                        await onForceExit(trade.trade_id);
                        setExpandedId(null);
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* 3. Quick Trade History Drawer */}
      <section className="card-obsidian overflow-hidden">
        <button
          onClick={() => {
            hapticTap();
            setHistoryOpen((v) => !v);
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#8B949E]" />
            <span className="text-xs font-semibold">最近已平仓记录</span>
            <span className="text-[10px] font-num px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8B949E]">
              {closedTrades.length}
            </span>
          </div>
          {historyOpen ? (
            <ChevronUp className="w-4 h-4 text-[#8B949E]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#8B949E]" />
          )}
        </button>

        {historyOpen && (
          <div className="border-t border-white/[0.06] divide-y divide-white/[0.05] max-h-96 overflow-y-auto">
            {closedTrades.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#8B949E]">暂无历史平仓记录</div>
            ) : (
              closedTrades.map((t) => {
                const win = t.profit_abs >= 0;
                const meta = pairMeta(t.pair);
                return (
                  <div key={t.trade_id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {win ? (
                          <TrendingUp className="w-3.5 h-3.5 text-[#00D68F]" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5 text-[#FF4D6A]" />
                        )}
                        <span className="text-xs font-semibold">{meta.symbol}</span>
                        <span className="text-[10px] font-num text-[#8B949E]">
                          {t.is_short ? 'SHORT' : 'LONG'}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-[#8B949E] truncate">
                          {labelExitReason(t.exit_reason)}
                        </span>
                      </div>
                      <div className="text-[10px] font-num text-[#8B949E] mt-0.5">
                        {fmtPrice(t.open_rate)} → {fmtPrice(t.close_rate)} · 时长{' '}
                        {fmtDuration(t.open_date, t.close_date)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-bold font-num ${
                          win ? 'text-[#00D68F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {fmtPct(t.profit_pct)}
                      </div>
                      <div className="text-[10px] font-num text-[#8B949E]">
                        {fmtUsdt(t.profit_abs, true)}U
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </div>
  );
};
