// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import React from 'react';
import { AlertTriangle, BrainCircuit, Compass, RefreshCw, Sparkles } from 'lucide-react';
import type { AiBriefResponse, WaveAnalysis, WaveMap } from '../types';
import { fmtPrice, pairMeta } from '../utils/format';
import { hapticTap } from '../services/haptics';

interface RadarTabProps {
  configured: boolean;
  waves: WaveMap | null;
  wavesLoading: boolean;
  aiBrief: AiBriefResponse | null;
  aiLoading: boolean;
  onRefreshWaves: () => Promise<void>;
  onRefreshAi: () => Promise<void>;
  onOpenSettings: () => void;
}

/**
 * Lightweight, zero-dependency, XSS-safe Markdown block renderer for DeepSeek briefings.
 */
function renderMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((raw, idx) => {
    const line = raw.trimEnd();
    if (!line.trim()) return <div key={idx} className="h-2" />;

    const renderInline = (content: string) => {
      const tokens = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
      return tokens.map((tok, i) => {
        if (tok.startsWith('**') && tok.endsWith('**')) {
          return (
            <strong key={i} className="text-[#F0F6FC] font-semibold">
              {tok.slice(2, -2)}
            </strong>
          );
        }
        if (tok.startsWith('`') && tok.endsWith('`')) {
          return (
            <code
              key={i}
              className="px-1 py-0.5 rounded bg-white/[0.08] text-[#22D3EE] font-num text-[11px]"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={i}>{tok}</React.Fragment>;
      });
    };

    if (line.startsWith('### ')) {
      return (
        <h4 key={idx} className="text-xs font-semibold text-[#22D3EE] mt-2 mb-1">
          {renderInline(line.slice(4))}
        </h4>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h3 key={idx} className="text-sm font-bold text-[#F0F6FC] mt-2.5 mb-1">
          {renderInline(line.slice(3))}
        </h3>
      );
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      return (
        <div key={idx} className="flex gap-1.5 text-xs text-[#C9D1D9] leading-relaxed pl-1">
          <span className="text-[#A855F7] shrink-0">•</span>
          <span>{renderInline(line.slice(2))}</span>
        </div>
      );
    }
    return (
      <p key={idx} className="text-xs text-[#C9D1D9] leading-relaxed">
        {renderInline(line)}
      </p>
    );
  });
}

const WaveLadder: React.FC<{ wave: WaveAnalysis }> = ({ wave }) => {
  const isDown = wave.dir === 'DOWN';
  const last = wave.last ?? 0;
  const inv = wave.invalid ?? wave.C?.price ?? last;
  const t1 = wave.t1 ?? last;
  const t2 = wave.t2 ?? last;
  const t3 = wave.t3 ?? last;

  // Compute where current price sits along [Invalid C -> T3]
  const span = Math.abs(t3 - inv) || 1;
  const rawProgress = isDown ? (inv - last) / span : (last - inv) / span;
  const pctPos = Math.max(0, Math.min(100, rawProgress * 100));

  const t1Pos = Math.max(8, Math.min(92, (Math.abs(t1 - inv) / span) * 100));
  const t2Pos = Math.max(12, Math.min(96, (Math.abs(t2 - inv) / span) * 100));

  return (
    <div className="mt-3 space-y-2">
      {/* Horizontal Target Ladder */}
      <div className="relative pt-5 pb-1">
        <div className="h-2 rounded-full bg-white/[0.07] relative overflow-hidden">
          <div
            className={`absolute inset-y-0 left-0 rounded-full ${
              isDown
                ? 'bg-gradient-to-r from-[#FF4D6A]/40 via-[#FF4D6A]/70 to-[#FF4D6A]'
                : 'bg-gradient-to-r from-[#00D68F]/40 via-[#00D68F]/70 to-[#00D68F]'
            }`}
            style={{ width: `${pctPos}%` }}
          />
        </div>

        {/* Milestone ticks */}
        <div
          className="absolute top-4 w-[1.5px] h-3.5 bg-white/40"
          style={{ left: `${t1Pos}%` }}
        />
        <div
          className="absolute top-4 w-[1.5px] h-3.5 bg-white/40"
          style={{ left: `${t2Pos}%` }}
        />

        {/* Current price floating tag */}
        <div
          className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
          style={{ left: `${Math.min(90, Math.max(10, pctPos))}%` }}
        >
          <span className="text-[9px] font-num font-bold px-1.5 py-0.5 rounded bg-[#22D3EE] text-[#090C10] whitespace-nowrap shadow">
            现价 {fmtPrice(last)}
          </span>
        </div>
      </div>

      {/* Target grid */}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-xl bg-[#090C10]/80 border border-white/[0.06] py-1.5 px-1">
          <div className="text-[9px] text-[#8B949E]">T1 等距 (1.0x)</div>
          <div className="text-xs font-num font-bold mt-0.5">{fmtPrice(t1)}</div>
        </div>
        <div className="rounded-xl bg-[#090C10]/80 border border-white/[0.06] py-1.5 px-1">
          <div className="text-[9px] text-[#8B949E]">T2 强延 (1.272x)</div>
          <div className="text-xs font-num font-bold mt-0.5">{fmtPrice(t2)}</div>
        </div>
        <div className="rounded-xl bg-[#090C10]/80 border border-white/[0.06] py-1.5 px-1">
          <div className="text-[9px] text-[#8B949E]">T3 黄金 (1.618x)</div>
          <div className="text-xs font-num font-bold mt-0.5 text-[#22D3EE]">{fmtPrice(t3)}</div>
        </div>
      </div>
    </div>
  );
};

export const RadarTab: React.FC<RadarTabProps> = ({
  configured,
  waves,
  wavesLoading,
  aiBrief,
  aiLoading,
  onRefreshWaves,
  onRefreshAi,
  onOpenSettings,
}) => {
  if (!configured) {
    return (
      <div className="card-obsidian p-6 text-center space-y-3 mt-4">
        <Compass className="w-8 h-8 text-[#22D3EE] mx-auto" />
        <h2 className="text-base font-semibold">连接 AI 雷达与波浪引擎</h2>
        <p className="text-xs text-[#8B949E]">请先在「警报设置」配置方向控制台 (:18081) 连接。</p>
        <button
          onClick={onOpenSettings}
          className="px-4 py-2.5 rounded-xl bg-[#22D3EE] text-[#090C10] text-xs font-semibold"
        >
          前往配置
        </button>
      </div>
    );
  }

  const waveEntries = Object.entries(waves || {});

  return (
    <div className="space-y-4 pb-6">
      {/* 1. DeepSeek AI Cross-Validation Briefing Card */}
      <section className="card-obsidian p-4 border-[#A855F7]/35 bg-gradient-to-br from-[#161326] via-[#11161F] to-[#11161F]">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#A855F7]/20 border border-[#A855F7]/40 flex items-center justify-center shrink-0">
              <BrainCircuit className="w-4 h-4 text-[#D8B4FE]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                <span className="whitespace-nowrap">DeepSeek 交叉研判</span>
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#22D3EE]/15 text-[#22D3EE] font-medium whitespace-nowrap shrink-0">
                  只读副驾驶
                </span>
              </div>
              <div className="text-[10px] font-num text-[#8B949E] mt-0.5 break-all">
                {aiBrief?.model
                  ? `${aiBrief.model}${aiBrief.updated_at ? ` · ${aiBrief.updated_at.slice(5, 16)}` : ''}`
                  : '4H 压力墙 + 12H 衰竭 + 1D 波浪'}
              </div>
            </div>
          </div>

          <button
            disabled={aiLoading}
            onClick={() => {
              hapticTap();
              onRefreshAi();
            }}
            className="shrink-0 px-2.5 py-1.5 rounded-xl bg-[#A855F7] text-white text-[11px] font-semibold flex items-center gap-1 active:scale-95 craft-transition disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
            {aiLoading ? '研判中...' : '刷新研报'}
          </button>
        </div>

        {aiLoading ? (
          <div className="space-y-2 py-2">
            <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
            <div className="h-3.5 w-full rounded skeleton-shimmer" />
            <div className="h-3.5 w-5/6 rounded skeleton-shimmer" />
          </div>
        ) : aiBrief?.ok && aiBrief.brief ? (
          <div className="pt-2 border-t border-white/[0.07]">{renderMarkdown(aiBrief.brief)}</div>
        ) : aiBrief && !aiBrief.ok ? (
          <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 p-3 text-xs text-[#F59E0B]">
            {aiBrief.error || '后端尚未配置 AI_API_KEY，请在 .env 中配置 OpenAI 兼容网关后重试。'}
          </div>
        ) : (
          <p className="text-xs text-[#8B949E] leading-relaxed">
            点击右上角「刷新 AI 研报」，实时拉取 1D 对数波浪、4H 结构与 12H MACD 衰竭状态生成只读决策简报（绝不自动下单）。
          </p>
        )}
      </section>

      {/* 2. 1D Log-Scale Elliott Wave Radar Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8B949E]">
            1D 对数三浪雷达 ({waveEntries.length})
          </h3>
          <button
            disabled={wavesLoading}
            onClick={() => {
              hapticTap();
              onRefreshWaves();
            }}
            className="text-[11px] text-[#22D3EE] flex items-center gap-1 active:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${wavesLoading ? 'animate-spin' : ''}`} />
            强制刷新
          </button>
        </div>

        {wavesLoading && waveEntries.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-obsidian p-4 h-36 skeleton-shimmer" />
            ))}
          </div>
        ) : waveEntries.length === 0 ? (
          <div className="card-obsidian p-6 text-center text-xs text-[#8B949E]">
            暂无波浪数据，请点击上方「强制刷新」拉取 Gate.io 日线数据。
          </div>
        ) : (
          waveEntries.map(([pair, w]) => {
            const meta = pairMeta(pair);
            const isDown = w.dir === 'DOWN';

            return (
              <div key={pair} className="card-obsidian p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{meta.symbol}</span>
                    {w.ok ? (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          isDown
                            ? 'bg-[#FF4D6A]/15 text-[#FF4D6A]'
                            : 'bg-[#00D68F]/15 text-[#00D68F]'
                        }`}
                      >
                        {isDown ? '日线下跌浪 A→B→C' : '日线上涨浪 A→B→C'}
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-[#8B949E]">
                        {w.error || '结构成型中'}
                      </span>
                    )}
                  </div>

                  {w.ok && (
                    <span className="text-[10px] font-num text-[#8B949E]">
                      失效位 C: <strong className="text-[#F0F6FC]">{fmtPrice(w.invalid)}</strong>
                    </span>
                  )}
                </div>

                {w.ok && w.A && w.B && w.C && (
                  <>
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] font-num text-[#8B949E] flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.04]">
                        A({w.A.date}) {fmtPrice(w.A.price)}
                      </span>
                      <span>→</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.04]">
                        B({w.B.date}) {fmtPrice(w.B.price)}
                      </span>
                      <span>→</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-[#F0F6FC]">
                        C({w.C.date}) {fmtPrice(w.C.price)}
                      </span>
                    </div>

                    <WaveLadder wave={w} />

                    {w.invalidated && (
                      <div className="mt-2.5 rounded-xl bg-[#FF4D6A]/15 border border-[#FF4D6A]/45 px-3 py-2 flex items-center gap-2 text-[11px] text-[#FF4D6A] font-medium">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          现价 {fmtPrice(w.last)} 已突破失效位 C ({fmtPrice(w.invalid)})，请复核宏观大方向！
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
