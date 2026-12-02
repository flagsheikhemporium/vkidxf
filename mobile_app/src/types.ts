// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
export type BiasDirection = 'LONG' | 'SHORT' | 'NEUTRAL' | 'AUTO';
export type EngineMode = 'SWING' | 'SCALP';
export type TabId = 'portfolio' | 'control' | 'radar' | 'alerts';

export interface ConnectionProfile {
  freqtradeUrl: string;
  freqtradeUsername: string;
  freqtradePassword: string;
  biasPanelUrl: string;
  biasPanelToken: string;
  demoMode: boolean;
}

export interface ConnectionHealth {
  freqtradeOnline: boolean;
  freqtradeLatencyMs: number | null;
  biasOnline: boolean;
  biasLatencyMs: number | null;
  botState: string;
  runmode: string;
  strategy: string;
}

export interface PairBiasConfig {
  bias: BiasDirection;
  mode: EngineMode;
  initial_layers: number;
  add_layers: number;
  max_layers: number;
  manual_sl?: number | null;
  note?: string;
}

export interface BiasMap {
  _global: {
    max_total_layers: number;
  };
  [pair: string]: PairBiasConfig | { max_total_layers: number };
}

export interface OpenTrade {
  trade_id: number;
  pair: string;
  is_short: boolean;
  open_date: string;
  open_rate: number;
  current_rate: number;
  amount: number;
  stake_amount: number;
  leverage: number;
  stop_loss_abs?: number | null;
  profit_pct: number;
  profit_abs: number;
  enter_tag?: string;
  nr_of_successful_entries?: number;
}

export interface ClosedTrade {
  trade_id: number;
  pair: string;
  is_short: boolean;
  open_date: string;
  close_date: string;
  open_rate: number;
  close_rate: number;
  stake_amount: number;
  leverage: number;
  profit_pct: number;
  profit_abs: number;
  exit_reason?: string;
  enter_tag?: string;
  is_open?: boolean;
}

export interface BalanceSummary {
  total: number;
  free: number;
  used: number;
  startingCapital: number;
  closedProfitCoin: number;
  closedProfitPct: number;
  allProfitCoin: number;
  closedTradeCount: number;
  winningTrades: number;
  losingTrades: number;
  peakEquity: number;
  drawdownPct: number;
  ddThrottled: boolean;
}

export interface WavePivot {
  date: string;
  price: number;
}

export interface WaveAnalysis {
  ok: boolean;
  error?: string;
  dir?: 'UP' | 'DOWN';
  pct?: number;
  last?: number;
  A?: WavePivot;
  B?: WavePivot;
  C?: WavePivot;
  t1?: number;
  t2?: number;
  t3?: number;
  invalid?: number;
  invalidated?: boolean;
}

export type WaveMap = Record<string, WaveAnalysis>;

export interface AiBriefResponse {
  ok: boolean;
  model?: string;
  updated_at?: string;
  brief?: string;
  error?: string;
}

export interface PriceAlertRule {
  id: string;
  contract: string;
  op: '<=' | '>=';
  price: number;
  title: string;
  note: string;
  triggered: boolean;
  triggered_at?: string;
  triggered_price?: number;
}
