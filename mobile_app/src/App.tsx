// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  Activity,
  Bell,
  Compass,
  RefreshCw,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import type {
  AiBriefResponse,
  BalanceSummary,
  BiasDirection,
  BiasMap,
  ClosedTrade,
  ConnectionHealth,
  ConnectionProfile,
  EngineMode,
  OpenTrade,
  PriceAlertRule,
  TabId,
  WaveMap,
} from './types';
import {
  clearProfile,
  EMPTY_PROFILE,
  loadLocalAlerts,
  loadProfile,
  saveLocalAlerts,
  saveProfile,
} from './services/storage';
import { QuantApiClient } from './services/api';
import { hapticTap } from './services/haptics';
import { PortfolioTab } from './tabs/PortfolioTab';
import { ControlTab } from './tabs/ControlTab';
import { RadarTab } from './tabs/RadarTab';
import { AlertsTab } from './tabs/AlertsTab';

const DEFAULT_HEALTH: ConnectionHealth = {
  freqtradeOnline: false,
  freqtradeLatencyMs: null,
  biasOnline: false,
  biasLatencyMs: null,
  botState: 'offline',
  runmode: '-',
  strategy: '-',
};

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'portfolio', label: '持仓总览', icon: Activity },
  { id: 'control', label: '策略控盘', icon: SlidersHorizontal },
  { id: 'radar', label: 'AI 雷达', icon: Compass },
  { id: 'alerts', label: '警报设置', icon: Bell },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('portfolio');
  const [profile, setProfile] = useState<ConnectionProfile>(EMPTY_PROFILE);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [health, setHealth] = useState<ConnectionHealth>(DEFAULT_HEALTH);
  const [balance, setBalance] = useState<BalanceSummary | null>(null);
  const [openTrades, setOpenTrades] = useState<OpenTrade[]>([]);
  const [closedTrades, setClosedTrades] = useState<ClosedTrade[]>([]);
  const [biasMap, setBiasMap] = useState<BiasMap | null>(null);
  const [waves, setWaves] = useState<WaveMap | null>(null);
  const [aiBrief, setAiBrief] = useState<AiBriefResponse | null>(null);
  const [alerts, setAlerts] = useState<PriceAlertRule[]>([]);
  const [alertsSynced, setAlertsSynced] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [wavesLoading, setWavesLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const client = useMemo(() => new QuantApiClient(profile), [profile]);
  const ftConfigured = profile.demoMode || client.hasFreqtradeConfig();
  const biasConfigured = profile.demoMode || client.hasBiasConfig();

  // Configure native dark status bar & Android back button
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#090C10' }).catch(() => {});
      const sub = CapApp.addListener('backButton', () => {
        if (activeTab !== 'portfolio') {
          setActiveTab('portfolio');
        } else {
          CapApp.exitApp();
        }
      });
      return () => {
        sub.then((h) => h.remove());
      };
    }
  }, [activeTab]);

  // Initial load from encrypted Keystore / Preferences
  useEffect(() => {
    (async () => {
      const [p, localAlerts] = await Promise.all([loadProfile(), loadLocalAlerts()]);
      setProfile(p);
      setAlerts(localAlerts);
      setProfileLoaded(true);
    })();
  }, []);

  const refreshAll = useCallback(
    async (silent = false) => {
      if (!profileLoaded) return;
      if (!silent) setRefreshing(true);
      try {
        const h = await client.checkHealth();
        setHealth(h);

        const jobs: Promise<void>[] = [];

        if (ftConfigured) {
          jobs.push(
            client
              .fetchPortfolio()
              .then((res) => {
                setBalance(res.balance);
                setOpenTrades(res.openTrades);
                setClosedTrades(res.closedTrades);
              })
              .catch((e) => {
                if (!silent) showToast(String(e?.message || e));
              }),
          );
        }

        if (biasConfigured) {
          jobs.push(
            client
              .fetchBias()
              .then((b) => setBiasMap(b))
              .catch((e) => {
                if (!silent) showToast(String(e?.message || e));
              }),
          );
          jobs.push(
            client.fetchAlerts().then((res) => {
              setAlertsSynced(res.synced);
              if (res.synced) setAlerts(res.rules);
            }),
          );
        }

        await Promise.all(jobs);
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [profileLoaded, client, ftConfigured, biasConfigured, showToast],
  );

  // Trigger refresh when profile loads or updates + 15s live auto-polling
  useEffect(() => {
    if (!profileLoaded) return;
    refreshAll(false);
    const id = window.setInterval(() => refreshAll(true), 15000);
    return () => window.clearInterval(id);
  }, [profileLoaded, refreshAll]);

  // Lazy-load 1D waves when switching to Radar tab
  useEffect(() => {
    if (activeTab === 'radar' && biasConfigured && !waves && !wavesLoading) {
      setWavesLoading(true);
      client
        .fetchWaves(false)
        .then((w) => setWaves(w))
        .catch((e) => showToast(String(e?.message || e)))
        .finally(() => setWavesLoading(false));
    }
  }, [activeTab, biasConfigured, waves, wavesLoading, client, showToast]);

  const handleForceExit = async (tradeId: number) => {
    try {
      await client.forceExitTrade(tradeId);
      if (profile.demoMode) {
        setOpenTrades((prev) => prev.filter((t) => t.trade_id !== tradeId));
      }
      showToast(`已提交市价平仓指令 (#${tradeId})`);
      if (!profile.demoMode) await refreshAll(true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '平仓失败');
    }
  };

  const handleForceExitAll = async () => {
    try {
      await client.forceExitAll(openTrades);
      if (profile.demoMode) setOpenTrades([]);
      showToast('已提交全部市价平仓指令');
      if (!profile.demoMode) await refreshAll(true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '批量平仓失败');
    }
  };

  const handleTogglePause = async (pause: boolean) => {
    try {
      await client.setBotPaused(pause);
      setHealth((h) => ({ ...h, botState: pause ? 'paused' : 'running' }));
      showToast(pause ? '已暂停开新单（现有持仓止损继续生效）' : '已恢复策略自动开单');
      if (!profile.demoMode) await refreshAll(true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '切换状态失败');
    }
  };

  const handleUpdateGlobal = async (maxLayers: number) => {
    const prev = biasMap;
    if (biasMap) {
      setBiasMap({ ...biasMap, _global: { max_total_layers: maxLayers } });
    }
    try {
      const updated = await client.updateGlobalMaxLayers(maxLayers);
      setBiasMap(updated);
      showToast(`全局总上限已更新 → ${maxLayers.toFixed(1)} 层`);
    } catch (e: unknown) {
      setBiasMap(prev);
      showToast(e instanceof Error ? e.message : '更新全局上限失败');
    }
  };

  const handleUpdatePair = async (payload: {
    pair: string;
    bias: BiasDirection;
    mode: EngineMode;
    initial_layers: number;
    add_layers: number;
    max_layers: number;
    manual_sl?: number | null;
    note?: string;
  }) => {
    const prev = biasMap;
    // Instant optimistic UI update per spec
    if (biasMap) {
      setBiasMap({
        ...biasMap,
        [payload.pair]: {
          bias: payload.bias,
          mode: payload.mode,
          initial_layers: payload.initial_layers,
          add_layers: payload.add_layers,
          max_layers: payload.max_layers,
          manual_sl: payload.manual_sl ?? null,
          note: payload.note ?? '',
        },
      });
    }
    try {
      const updated = await client.updatePairBias(payload);
      setBiasMap(updated);
      showToast(
        `${payload.pair.split('/')[0]} → ${payload.bias} · ${payload.mode} (${payload.initial_layers}/${payload.max_layers}层)`,
      );
    } catch (e: unknown) {
      setBiasMap(prev);
      showToast(e instanceof Error ? e.message : '更新失败');
    }
  };

  const handleSaveProfile = async (next: ConnectionProfile) => {
    await saveProfile(next);
    setProfile(next);
    setWaves(null);
    setAiBrief(null);
    showToast(next.demoMode ? '已切换到演示模式' : '连接配置已加密保存，正在测试节点...');
  };

  const handleResetProfile = async () => {
    await clearProfile();
    setProfile({ ...EMPTY_PROFILE });
    setBalance(null);
    setOpenTrades([]);
    setClosedTrades([]);
    setBiasMap(null);
    setWaves(null);
    setAiBrief(null);
    setHealth(DEFAULT_HEALTH);
    showToast('已清除本地凭据');
  };

  const handleUpdateAlerts = async (rules: PriceAlertRule[]) => {
    setAlerts(rules);
    await saveLocalAlerts(rules);
  };

  const onlineAny = health.freqtradeOnline || health.biasOnline;
  const globalMaxLayers = Number(biasMap?._global?.max_total_layers ?? 10.0);

  return (
    <div className="min-h-screen bg-[#090C10] text-[#F0F6FC] flex flex-col max-w-md mx-auto relative">
      {/* Top Status Header */}
      <header className="sticky top-0 z-30 glass-panel border-x-0 border-t-0 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#22D3EE]/25 to-[#00D68F]/15 border border-[#22D3EE]/40 flex items-center justify-center">
            <Terminal className="w-4 h-4 text-[#22D3EE]" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight leading-none flex items-center gap-1.5">
              Quant Bias
              {profile.demoMode && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#A855F7]/25 text-[#D8B4FE] font-semibold">
                  DEMO
                </span>
              )}
            </div>
            <div className="text-[10px] font-num text-[#8B949E] mt-1 flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  onlineAny ? 'bg-[#00D68F]' : 'bg-[#FF4D6A]'
                }`}
              />
              {onlineAny
                ? `Online · ${health.freqtradeLatencyMs ?? health.biasLatencyMs ?? 0}ms`
                : '未连接节点'}
            </div>
          </div>
        </div>

        <button
          disabled={refreshing}
          onClick={() => {
            hapticTap();
            refreshAll(false);
          }}
          className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center active:scale-90 craft-transition"
          aria-label="刷新实时数据"
        >
          <RefreshCw className={`w-4 h-4 text-[#8B949E] ${refreshing ? 'animate-spin text-[#22D3EE]' : ''}`} />
        </button>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm pointer-events-none">
          <div className="glass-panel rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#F0F6FC] text-center shadow-2xl border-[#22D3EE]/35">
            {toast}
          </div>
        </div>
      )}

      {/* Main Scrollable Viewport */}
      <main className="flex-1 px-3.5 pt-3.5 pb-24 overflow-y-auto">
        {activeTab === 'portfolio' && (
          <PortfolioTab
            loading={refreshing}
            configured={ftConfigured}
            health={health}
            balance={balance}
            openTrades={openTrades}
            closedTrades={closedTrades}
            globalMaxLayers={globalMaxLayers}
            onForceExit={handleForceExit}
            onForceExitAll={handleForceExitAll}
            onTogglePause={handleTogglePause}
            onOpenSettings={() => setActiveTab('alerts')}
          />
        )}

        {activeTab === 'control' && (
          <ControlTab
            loading={refreshing}
            configured={biasConfigured}
            biasMap={biasMap}
            onUpdateGlobal={handleUpdateGlobal}
            onUpdatePair={handleUpdatePair}
            onOpenSettings={() => setActiveTab('alerts')}
          />
        )}

        {activeTab === 'radar' && (
          <RadarTab
            configured={biasConfigured}
            waves={waves}
            wavesLoading={wavesLoading}
            aiBrief={aiBrief}
            aiLoading={aiLoading}
            onRefreshWaves={async () => {
              setWavesLoading(true);
              try {
                const w = await client.fetchWaves(true);
                setWaves(w);
                showToast('1D 对数波浪雷达已刷新');
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : '波浪拉取失败');
              } finally {
                setWavesLoading(false);
              }
            }}
            onRefreshAi={async () => {
              setAiLoading(true);
              try {
                const brief = await client.fetchAiBrief(true);
                setAiBrief(brief);
                if (brief.ok) showToast('DeepSeek AI 研报已更新');
              } finally {
                setAiLoading(false);
              }
            }}
            onOpenSettings={() => setActiveTab('alerts')}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsTab
            profile={profile}
            health={health}
            alertsSynced={alertsSynced}
            alerts={alerts}
            onSaveProfile={handleSaveProfile}
            onResetProfile={handleResetProfile}
            onUpdateAlerts={handleUpdateAlerts}
            onToast={showToast}
          />
        )}
      </main>

      {/* Bottom 4-Tab Navigation Bar */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-40 glass-panel border-x-0 border-b-0 safe-bottom">
        <div className="grid grid-cols-4 px-2 pt-2 pb-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  hapticTap();
                  setActiveTab(tab.id);
                }}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl craft-transition focus:outline-none ${
                  active ? 'text-[#22D3EE]' : 'text-[#8B949E] hover:text-[#F0F6FC]'
                }`}
              >
                <div
                  className={`p-1.5 rounded-xl craft-transition ${
                    active ? 'bg-[#22D3EE]/15' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </div>
                <span className="text-[10px] font-medium mt-0.5">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
