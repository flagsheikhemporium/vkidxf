// free signals: https://194-242-56-10.sslip.io/m/gh
import { Capacitor, CapacitorHttp } from '@capacitor/core';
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
  WaveMap,
} from '../types';
import {
  DEMO_AI_BRIEF,
  DEMO_ALERTS,
  DEMO_BALANCE,
  DEMO_BIAS,
  DEMO_CLOSED_TRADES,
  DEMO_HEALTH,
  DEMO_OPEN_TRADES,
  DEMO_WAVES,
} from './demoData';

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function encodeBasicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return `Basic ${btoa(bin)}`;
}

interface HttpResult<T> {
  ok: boolean;
  status: number;
  data: T;
  latencyMs: number;
}

async function requestJson<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    headers?: Record<string, string>;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<HttpResult<T>> {
  const method = options.method || 'GET';
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const t0 = performance.now();

  if (Capacitor.isNativePlatform()) {
    const resp = await CapacitorHttp.request({
      url,
      method,
      headers,
      data: options.body,
      connectTimeout: options.timeoutMs ?? 12000,
      readTimeout: options.timeoutMs ?? 15000,
    });
    const latencyMs = Math.round(performance.now() - t0);
    const data = typeof resp.data === 'string' ? JSON.parse(resp.data) : resp.data;
    return {
      ok: resp.status >= 200 && resp.status < 300,
      status: resp.status,
      data: data as T,
      latencyMs,
    };
  }

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), options.timeoutMs ?? 15000);
  try {
    const resp = await fetch(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: ctrl.signal,
    });
    const latencyMs = Math.round(performance.now() - t0);
    const text = await resp.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    return {
      ok: resp.ok,
      status: resp.status,
      data: parsed as T,
      latencyMs,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

let demoBiasMemory: BiasMap = JSON.parse(JSON.stringify(DEMO_BIAS));

export class QuantApiClient {
  private profile: ConnectionProfile;

  constructor(profile: ConnectionProfile) {
    this.profile = profile;
  }

  private ftHeaders(): Record<string, string> {
    return {
      Authorization: encodeBasicAuth(this.profile.freqtradeUsername, this.profile.freqtradePassword),
    };
  }

  private biasHeaders(): Record<string, string> {
    return {
      'X-Token': this.profile.biasPanelToken,
    };
  }

  hasFreqtradeConfig(): boolean {
    return Boolean(this.profile.freqtradeUrl.trim() && this.profile.freqtradeUsername.trim());
  }

  hasBiasConfig(): boolean {
    return Boolean(this.profile.biasPanelUrl.trim() && this.profile.biasPanelToken.trim());
  }

  async checkHealth(): Promise<ConnectionHealth> {
    if (this.profile.demoMode) return { ...DEMO_HEALTH };

    const result: ConnectionHealth = {
      freqtradeOnline: false,
      freqtradeLatencyMs: null,
      biasOnline: false,
      biasLatencyMs: null,
      botState: 'offline',
      runmode: '-',
      strategy: '-',
    };

    const tasks: Promise<void>[] = [];

    if (this.hasFreqtradeConfig()) {
      const base = cleanBaseUrl(this.profile.freqtradeUrl);
      tasks.push(
        (async () => {
          try {
            const ping = await requestJson<{ status?: string }>(`${base}/api/v1/ping`, {
              timeoutMs: 6000,
            });
            if (ping.ok && ping.data?.status === 'pong') {
              result.freqtradeOnline = true;
              result.freqtradeLatencyMs = ping.latencyMs;
              const cfg = await requestJson<{ state?: string; runmode?: string; strategy?: string }>(
                `${base}/api/v1/show_config`,
                { headers: this.ftHeaders(), timeoutMs: 8000 },
              );
              if (cfg.ok) {
                result.botState = cfg.data.state || 'running';
                result.runmode = cfg.data.runmode || 'live';
                result.strategy = cfg.data.strategy || 'HumanBiasExecutionStrategy';
              }
            }
          } catch {
            // stays offline
          }
        })(),
      );
    }

    if (this.hasBiasConfig()) {
      const base = cleanBaseUrl(this.profile.biasPanelUrl);
      tasks.push(
        (async () => {
          try {
            const res = await requestJson<BiasMap>(`${base}/api/bias`, {
              headers: this.biasHeaders(),
              timeoutMs: 6000,
            });
            if (res.ok) {
              result.biasOnline = true;
              result.biasLatencyMs = res.latencyMs;
            }
          } catch {
            // stays offline
          }
        })(),
      );
    }

    await Promise.all(tasks);
    return result;
  }

  async fetchPortfolio(): Promise<{
    balance: BalanceSummary;
    openTrades: OpenTrade[];
    closedTrades: ClosedTrade[];
  }> {
    if (this.profile.demoMode) {
      return {
        balance: { ...DEMO_BALANCE },
        openTrades: DEMO_OPEN_TRADES.map((t) => ({ ...t })),
        closedTrades: DEMO_CLOSED_TRADES.map((t) => ({ ...t })),
      };
    }

    const base = cleanBaseUrl(this.profile.freqtradeUrl);
    const headers = this.ftHeaders();

    const [statusRes, tradesRes, profitRes, balanceRes] = await Promise.all([
      requestJson<OpenTrade[]>(`${base}/api/v1/status`, { headers, timeoutMs: 12000 }),
      requestJson<{ trades?: ClosedTrade[] }>(`${base}/api/v1/trades?limit=25`, {
        headers,
        timeoutMs: 12000,
      }),
      requestJson<Record<string, unknown>>(`${base}/api/v1/profit`, { headers, timeoutMs: 12000 }),
      requestJson<{
        total?: number;
        starting_capital?: number;
        currencies?: Array<{ currency: string; free: number; used: number; balance: number }>;
      }>(`${base}/api/v1/balance`, { headers, timeoutMs: 20000 }).catch(() => null),
    ]);

    if (!statusRes.ok) {
      throw new Error(`Freqtrade API 错误 (${statusRes.status})，请检查 URL 与账号密码`);
    }

    const openTrades = Array.isArray(statusRes.data) ? statusRes.data : [];
    const closedTrades = (tradesRes.data?.trades || [])
      .filter((t) => !t.is_open)
      .sort((a, b) => (b.trade_id || 0) - (a.trade_id || 0))
      .slice(0, 20);

    const p = profitRes.ok ? profitRes.data : {};
    const closedProfitCoin = Number(p.profit_closed_coin ?? 0);
    const closedProfitPct = Number(p.profit_closed_percent ?? 0);
    const allProfitCoin = Number(p.profit_all_coin ?? closedProfitCoin);
    const startingCapital = Number(
      balanceRes?.data?.starting_capital ?? p.starting_balance ?? 100,
    );

    const usdtRow = balanceRes?.data?.currencies?.find((c) => c.currency === 'USDT');
    const walletTotal = Number(balanceRes?.data?.total ?? startingCapital + allProfitCoin);
    const free = Number(usdtRow?.free ?? walletTotal);
    const used = Number(usdtRow?.used ?? 0);

    // Derive live equity & V24a drawdown throttle indicator (throttled when DD >= 10%)
    const liveEquity = Math.max(0.01, startingCapital + allProfitCoin);
    const maxProfit = Math.max(0, closedProfitCoin, allProfitCoin);
    const peakEquity = Math.max(startingCapital + maxProfit, liveEquity, startingCapital);
    const drawdownPct = peakEquity > 0 ? Math.max(0, ((peakEquity - liveEquity) / peakEquity) * 100) : 0;

    return {
      balance: {
        total: liveEquity,
        free,
        used,
        startingCapital,
        closedProfitCoin,
        closedProfitPct,
        allProfitCoin,
        closedTradeCount: Number(p.closed_trade_count ?? closedTrades.length),
        winningTrades: Number(p.winning_trades ?? closedTrades.filter((t) => t.profit_abs > 0).length),
        losingTrades: Number(p.losing_trades ?? closedTrades.filter((t) => t.profit_abs <= 0).length),
        peakEquity,
        drawdownPct,
        ddThrottled: drawdownPct >= 10.0,
      },
      openTrades,
      closedTrades,
    };
  }

  async forceExitTrade(tradeId: number): Promise<void> {
    if (this.profile.demoMode) return;
    const base = cleanBaseUrl(this.profile.freqtradeUrl);
    const res = await requestJson<Record<string, unknown>>(`${base}/api/v1/forceexit`, {
      method: 'POST',
      headers: this.ftHeaders(),
      body: { tradeid: tradeId, ordertype: 'market' },
      timeoutMs: 15000,
    });
    if (!res.ok) {
      throw new Error(`平仓请求失败 (${res.status})`);
    }
  }

  async forceExitAll(openTrades: OpenTrade[]): Promise<void> {
    if (this.profile.demoMode) return;
    for (const t of openTrades) {
      await this.forceExitTrade(t.trade_id);
    }
  }

  async setBotPaused(pause: boolean): Promise<void> {
    if (this.profile.demoMode) return;
    const base = cleanBaseUrl(this.profile.freqtradeUrl);
    const ep = pause ? 'pause' : 'start';
    const res = await requestJson<Record<string, unknown>>(`${base}/api/v1/${ep}`, {
      method: 'POST',
      headers: this.ftHeaders(),
      timeoutMs: 10000,
    });
    if (!res.ok) {
      throw new Error(`状态切换失败 (${res.status})`);
    }
  }

  async fetchBias(): Promise<BiasMap> {
    if (this.profile.demoMode) return JSON.parse(JSON.stringify(demoBiasMemory));
    const base = cleanBaseUrl(this.profile.biasPanelUrl);
    const res = await requestJson<BiasMap>(`${base}/api/bias`, {
      headers: this.biasHeaders(),
      timeoutMs: 10000,
    });
    if (!res.ok) {
      throw new Error(res.status === 401 ? '方向控制台口令无效 (401)' : `获取方向失败 (${res.status})`);
    }
    return res.data;
  }

  async updateGlobalMaxLayers(maxTotalLayers: number): Promise<BiasMap> {
    if (this.profile.demoMode) {
      demoBiasMemory = { ...demoBiasMemory, _global: { max_total_layers: maxTotalLayers } };
      return JSON.parse(JSON.stringify(demoBiasMemory));
    }
    const base = cleanBaseUrl(this.profile.biasPanelUrl);
    const res = await requestJson<{ ok?: boolean; data?: BiasMap }>(`${base}/api/bias`, {
      method: 'POST',
      headers: this.biasHeaders(),
      body: { _global: true, max_total_layers: maxTotalLayers },
      timeoutMs: 10000,
    });
    if (!res.ok) throw new Error(`更新全局上限失败 (${res.status})`);
    return res.data.data || (await this.fetchBias());
  }

  async updatePairBias(payload: {
    pair: string;
    bias: BiasDirection;
    mode: EngineMode;
    initial_layers: number;
    add_layers: number;
    max_layers: number;
    manual_sl?: number | null;
    note?: string;
  }): Promise<BiasMap> {
    if (this.profile.demoMode) {
      demoBiasMemory = {
        ...demoBiasMemory,
        [payload.pair]: {
          bias: payload.bias,
          mode: payload.mode,
          initial_layers: payload.initial_layers,
          add_layers: payload.add_layers,
          max_layers: payload.max_layers,
          manual_sl: payload.manual_sl ?? null,
          note: payload.note ?? '',
        },
      };
      return JSON.parse(JSON.stringify(demoBiasMemory));
    }
    const base = cleanBaseUrl(this.profile.biasPanelUrl);
    const res = await requestJson<{ ok?: boolean; data?: BiasMap }>(`${base}/api/bias`, {
      method: 'POST',
      headers: this.biasHeaders(),
      body: payload,
      timeoutMs: 10000,
    });
    if (!res.ok) throw new Error(`更新 ${payload.pair} 失败 (${res.status})`);
    return res.data.data || (await this.fetchBias());
  }

  async fetchWaves(force = false): Promise<WaveMap> {
    if (this.profile.demoMode) return JSON.parse(JSON.stringify(DEMO_WAVES));
    const base = cleanBaseUrl(this.profile.biasPanelUrl);
    const res = await requestJson<WaveMap>(`${base}/api/waves${force ? '?force=1' : ''}`, {
      headers: this.biasHeaders(),
      timeoutMs: 25000,
    });
    if (!res.ok) throw new Error(`拉取 1D 波浪失败 (${res.status})`);
    return res.data;
  }

  async fetchAiBrief(force = false): Promise<AiBriefResponse> {
    if (this.profile.demoMode) return { ...DEMO_AI_BRIEF };
    const base = cleanBaseUrl(this.profile.biasPanelUrl);
    const res = await requestJson<AiBriefResponse>(`${base}/api/ai_brief${force ? '?force=1' : ''}`, {
      headers: this.biasHeaders(),
      timeoutMs: 45000,
    });
    if (!res.ok) {
      return {
        ok: false,
        error: res.data?.error || `AI 研报请求失败 (${res.status})`,
      };
    }
    return res.data;
  }

  async fetchAlerts(): Promise<{ synced: boolean; rules: PriceAlertRule[] }> {
    if (this.profile.demoMode) {
      return { synced: true, rules: DEMO_ALERTS.map((r) => ({ ...r })) };
    }
    if (!this.hasBiasConfig()) return { synced: false, rules: [] };
    try {
      const base = cleanBaseUrl(this.profile.biasPanelUrl);
      const res = await requestJson<PriceAlertRule[]>(`${base}/api/alerts`, {
        headers: this.biasHeaders(),
        timeoutMs: 5000,
      });
      if (res.ok && Array.isArray(res.data)) {
        return { synced: true, rules: res.data };
      }
    } catch {
      // backend may not expose /api/alerts yet; gracefully fall back to local alerts.json manager
    }
    return { synced: false, rules: [] };
  }
}
