// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import React, { useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Gauge,
  Minus,
  Plus,
  Save,
  SlidersHorizontal,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { BiasDirection, BiasMap, EngineMode, PairBiasConfig } from '../types';
import { pairMeta } from '../utils/format';
import { hapticMedium, hapticSuccess, hapticTap } from '../services/haptics';

interface ControlTabProps {
  loading: boolean;
  configured: boolean;
  biasMap: BiasMap | null;
  onUpdateGlobal: (maxLayers: number) => Promise<void>;
  onUpdatePair: (payload: {
    pair: string;
    bias: BiasDirection;
    mode: EngineMode;
    initial_layers: number;
    add_layers: number;
    max_layers: number;
    manual_sl?: number | null;
    note?: string;
  }) => Promise<void>;
  onOpenSettings: () => void;
}

const BIAS_OPTIONS: Array<{
  value: BiasDirection;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'LONG',
    label: 'LONG',
    activeClass: 'bg-[#00D68F]/20 text-[#00D68F] border-[#00D68F]/60 shadow-sm shadow-[#00D68F]/20',
  },
  {
    value: 'NEUTRAL',
    label: '观望',
    activeClass: 'bg-[#64748B]/25 text-[#F0F6FC] border-[#64748B]/60',
  },
  {
    value: 'SHORT',
    label: 'SHORT',
    activeClass: 'bg-[#FF4D6A]/20 text-[#FF4D6A] border-[#FF4D6A]/60 shadow-sm shadow-[#FF4D6A]/20',
  },
  {
    value: 'AUTO',
    label: '🤖 AUTO',
    activeClass: 'bg-[#22D3EE]/20 text-[#22D3EE] border-[#22D3EE]/60 shadow-sm shadow-[#22D3EE]/20',
  },
];

export const ControlTab: React.FC<ControlTabProps> = ({
  loading,
  configured,
  biasMap,
  onUpdateGlobal,
  onUpdatePair,
  onOpenSettings,
}) => {
  const [openDrawerPair, setOpenDrawerPair] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        initial_layers: string;
        add_layers: string;
        max_layers: string;
        manual_sl: string;
        note: string;
      }
    >
  >({});

  if (!configured) {
    return (
      <div className="card-obsidian p-6 text-center space-y-3 mt-4">
        <SlidersHorizontal className="w-8 h-8 text-[#22D3EE] mx-auto" />
        <h2 className="text-base font-semibold">连接方向控制台 (:18081)</h2>
        <p className="text-xs text-[#8B949E]">请先在「警报设置」填入控制面板地址与 X-Token。</p>
        <button
          onClick={onOpenSettings}
          className="px-4 py-2.5 rounded-xl bg-[#22D3EE] text-[#090C10] text-xs font-semibold"
        >
          前往配置
        </button>
      </div>
    );
  }

  if (loading && !biasMap) {
    return (
      <div className="space-y-3">
        <div className="card-obsidian p-4 h-20 skeleton-shimmer" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="card-obsidian p-4 h-36 skeleton-shimmer" />
        ))}
      </div>
    );
  }

  const globalMax = Number(biasMap?._global?.max_total_layers ?? 10.0);
  const pairs = Object.entries(biasMap || {}).filter(([k]) => k !== '_global') as Array<
    [string, PairBiasConfig]
  >;

  const adjustGlobal = async (delta: number) => {
    const next = Math.max(1.0, Math.min(10.0, Math.round((globalMax + delta) * 2) / 2));
    if (next === globalMax) return;
    hapticMedium();
    setSavingKey('_global');
    try {
      await onUpdateGlobal(next);
      hapticSuccess();
    } finally {
      setSavingKey(null);
    }
  };

  const toggleDrawer = (pair: string, cfg: PairBiasConfig) => {
    hapticTap();
    if (openDrawerPair === pair) {
      setOpenDrawerPair(null);
      return;
    }
    setDrafts((prev) => ({
      ...prev,
      [pair]: {
        initial_layers: String(cfg.initial_layers ?? 1.0),
        add_layers: String(cfg.add_layers ?? 0.5),
        max_layers: String(cfg.max_layers ?? 2.0),
        manual_sl: cfg.manual_sl != null ? String(cfg.manual_sl) : '',
        note: cfg.note ?? '',
      },
    }));
    setOpenDrawerPair(pair);
  };

  const quickUpdate = async (pair: string, cfg: PairBiasConfig, bias: BiasDirection, mode: EngineMode) => {
    hapticMedium();
    setSavingKey(pair);
    try {
      await onUpdatePair({
        pair,
        bias,
        mode,
        initial_layers: cfg.initial_layers ?? 1.0,
        add_layers: cfg.add_layers ?? 0.5,
        max_layers: cfg.max_layers ?? 2.0,
        manual_sl: cfg.manual_sl ?? null,
        note: cfg.note ?? '',
      });
      hapticSuccess();
    } finally {
      setSavingKey(null);
    }
  };

  const saveDrawer = async (pair: string, cfg: PairBiasConfig) => {
    const d = drafts[pair];
    if (!d) return;
    const initL = Math.max(0.5, Math.min(10, Number(d.initial_layers) || 1.0));
    const addL = Math.max(0.5, Math.min(5, Number(d.add_layers) || 0.5));
    const maxL = Math.max(initL, Math.min(10, Number(d.max_layers) || 2.0));
    const parsedSl = d.manual_sl.trim() === '' ? null : Number(d.manual_sl);
    setSavingKey(pair);
    try {
      await onUpdatePair({
        pair,
        bias: cfg.bias,
        mode: cfg.mode,
        initial_layers: initL,
        add_layers: addL,
        max_layers: maxL,
        manual_sl: parsedSl && !Number.isNaN(parsedSl) ? parsedSl : null,
        note: d.note.trim(),
      });
      hapticSuccess();
      setOpenDrawerPair(null);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-3.5 pb-6">
      {/* 1. Global Layer Cap Bar */}
      <section className="card-obsidian p-4 border-[#22D3EE]/25 bg-gradient-to-br from-[#11161F] to-[#0D1520]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F0F6FC]">
              <Gauge className="w-4 h-4 text-[#22D3EE]" />
              全局组合总层数上限
            </div>
            <div className="text-[11px] text-[#8B949E] mt-0.5">
              控制全标的合计名义仓位与逐仓杠杆（当前等效{' '}
              <span className="font-num text-[#22D3EE]">{Math.max(3, globalMax).toFixed(0)}x</span>）
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              disabled={savingKey === '_global' || globalMax <= 1}
              onClick={() => adjustGlobal(-0.5)}
              className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center active:scale-90 craft-transition disabled:opacity-40"
              aria-label="减少全局层数"
            >
              <Minus className="w-4 h-4" />
            </button>
            <div className="min-w-[66px] text-center font-num font-bold text-base text-[#22D3EE]">
              {globalMax.toFixed(1)}
              <span className="text-[10px] text-[#8B949E] ml-0.5">层</span>
            </div>
            <button
              disabled={savingKey === '_global' || globalMax >= 10}
              onClick={() => adjustGlobal(0.5)}
              className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center active:scale-90 craft-transition disabled:opacity-40"
              aria-label="增加全局层数"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Per-Pair Control Cards */}
      <section className="space-y-3">
        {pairs.map(([pair, cfg]) => {
          const meta = pairMeta(pair);
          const bias = (cfg.bias || 'NEUTRAL').toUpperCase() as BiasDirection;
          const mode = (cfg.mode || 'SWING').toUpperCase() as EngineMode;
          const isOpen = openDrawerPair === pair;
          const isBusy = savingKey === pair;
          const draft = drafts[pair];

          return (
            <div
              key={pair}
              className={`card-obsidian p-3.5 craft-transition ${
                isBusy ? 'opacity-80 border-[#22D3EE]/50' : ''
              }`}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-9 h-8 rounded-xl flex items-center justify-center font-num font-bold border border-white/[0.08] ${
                      meta.symbol.length >= 4 ? 'text-[10px]' : 'text-xs'
                    }`}
                    style={{ backgroundColor: `${meta.accent}18`, color: meta.accent }}
                  >
                    {meta.symbol}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm">{meta.symbol}</span>
                      <span className="text-[10px] text-[#8B949E]">{meta.name}</span>
                    </div>
                    <div className="text-[10px] font-num text-[#8B949E]">
                      首 {cfg.initial_layers}层 · +{cfg.add_layers}层 · 顶 {cfg.max_layers}层
                      {cfg.manual_sl ? ` · 锚SL ${cfg.manual_sl}` : ''}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => toggleDrawer(pair, cfg)}
                  className="px-2 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-[#8B949E] flex items-center gap-1"
                >
                  风控
                  {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* 4-Way Segmented Direction Control */}
              <div className="grid grid-cols-4 gap-1.5 mb-2">
                {BIAS_OPTIONS.map((opt) => {
                  const active = bias === opt.value;
                  return (
                    <button
                      key={opt.value}
                      disabled={isBusy}
                      onClick={() => quickUpdate(pair, cfg, opt.value, mode)}
                      className={`py-2 px-1 rounded-xl text-[11px] font-semibold border craft-transition active:scale-95 ${
                        active
                          ? opt.activeClass
                          : 'bg-white/[0.03] text-[#8B949E] border-white/[0.06] hover:border-white/[0.15]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* 2-Way Engine Mode Pill */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={isBusy}
                  onClick={() => quickUpdate(pair, cfg, bias, 'SWING')}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-medium border flex items-center justify-center gap-1.5 craft-transition active:scale-95 ${
                    mode === 'SWING'
                      ? 'bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/45'
                      : 'bg-white/[0.02] text-[#8B949E] border-white/[0.06]'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  SWING (V25a+V33b)
                </button>
                <button
                  disabled={isBusy}
                  onClick={() => quickUpdate(pair, cfg, bias, 'SCALP')}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-medium border flex items-center justify-center gap-1.5 craft-transition active:scale-95 ${
                    mode === 'SCALP'
                      ? 'bg-[#A855F7]/18 text-[#D8B4FE] border-[#A855F7]/50'
                      : 'bg-white/[0.02] text-[#8B949E] border-white/[0.06]'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  SCALP (V29a)
                </button>
              </div>

              {cfg.note && !isOpen && (
                <div className="mt-2 text-[10px] text-[#8B949E] truncate flex items-center gap-1">
                  <Bot className="w-3 h-3 shrink-0 text-[#64748B]" />
                  <span className="truncate">{cfg.note}</span>
                </div>
              )}

              {/* Collapsible Risk Drawer */}
              {isOpen && draft && (
                <div className="mt-3 pt-3 border-t border-white/[0.07] space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block">
                      <span className="text-[10px] text-[#8B949E]">首仓 (层)</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="10"
                        value={draft.initial_layers}
                        onChange={(e) =>
                          setDrafts((p) => ({
                            ...p,
                            [pair]: { ...p[pair], initial_layers: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-[#090C10] border border-white/[0.1] px-2.5 py-1.5 text-xs font-num text-[#F0F6FC] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-[#8B949E]">加仓 (层)</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="5"
                        value={draft.add_layers}
                        onChange={(e) =>
                          setDrafts((p) => ({
                            ...p,
                            [pair]: { ...p[pair], add_layers: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-[#090C10] border border-white/[0.1] px-2.5 py-1.5 text-xs font-num text-[#F0F6FC] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-[#8B949E]">单标上限</span>
                      <input
                        type="number"
                        step="0.5"
                        min="1"
                        max="10"
                        value={draft.max_layers}
                        onChange={(e) =>
                          setDrafts((p) => ({
                            ...p,
                            [pair]: { ...p[pair], max_layers: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-[#090C10] border border-white/[0.1] px-2.5 py-1.5 text-xs font-num text-[#F0F6FC] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[10px] text-[#8B949E]">manual_sl 关键止损锚 (可选)</span>
                      <input
                        type="number"
                        step="any"
                        placeholder="留空用 4H 自动结构"
                        value={draft.manual_sl}
                        onChange={(e) =>
                          setDrafts((p) => ({
                            ...p,
                            [pair]: { ...p[pair], manual_sl: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-[#090C10] border border-white/[0.1] px-2.5 py-1.5 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-[#8B949E]">策略备注</span>
                      <input
                        type="text"
                        placeholder="可选标注"
                        value={draft.note}
                        onChange={(e) =>
                          setDrafts((p) => ({
                            ...p,
                            [pair]: { ...p[pair], note: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-[#090C10] border border-white/[0.1] px-2.5 py-1.5 text-xs text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </label>
                  </div>

                  <button
                    disabled={isBusy}
                    onClick={() => saveDrawer(pair, cfg)}
                    className="w-full py-2 rounded-xl bg-[#22D3EE] text-[#090C10] text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] craft-transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    保存 {meta.symbol} 风控参数
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
};
