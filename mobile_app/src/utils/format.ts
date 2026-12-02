export function fmtPrice(v?: number | null): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 10000) return v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (abs >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 10) return v.toFixed(2);
  return v.toFixed(4);
}

export function fmtUsdt(v?: number | null, signed = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const prefix = signed && v > 0 ? '+' : '';
  const abs = Math.abs(v);
  const digits = abs >= 100 ? 2 : abs >= 1 ? 2 : 3;
  return `${prefix}${v.toFixed(digits)}`;
}

export function fmtPct(v?: number | null, signed = true): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const prefix = signed && v > 0 ? '+' : '';
  return `${prefix}${v.toFixed(2)}%`;
}

export function shortSymbol(pair: string): string {
  return pair.split('/')[0] || pair;
}

export function pairMeta(pair: string): { symbol: string; name: string; accent: string } {
  const sym = shortSymbol(pair);
  switch (sym) {
    case 'BTC':
      return { symbol: 'BTC', name: '比特币永续', accent: '#F59E0B' };
    case 'ETH':
      return { symbol: 'ETH', name: '以太坊永续', accent: '#627EEA' };
    case 'SOL':
      return { symbol: 'SOL', name: 'Solana 永续', accent: '#A855F7' };
    case 'XAU':
      return { symbol: 'XAU', name: '黄金永续', accent: '#EAB308' };
    case 'MSTR':
      return { symbol: 'MSTR', name: '微策略映射', accent: '#22D3EE' };
    case 'QQQ':
      return { symbol: 'QQQ', name: '纳指100映射', accent: '#38BDF8' };
    default:
      return { symbol: sym, name: pair, accent: '#8B949E' };
  }
}

export function inferModeFromTag(tag?: string): 'SWING' | 'SCALP' | 'BOX' {
  if (!tag) return 'SWING';
  if (tag.startsWith('scalp_mr_')) return 'SCALP';
  if (tag.startsWith('range_box_')) return 'BOX';
  return 'SWING';
}

export function labelExitReason(reason?: string): string {
  if (!reason) return '正常离场';
  const map: Record<string, string> = {
    stoploss_on_exchange: '交易所止损',
    stop_loss: '策略止损',
    trailing_stop_loss: '移动止盈',
    trend_4h_flip_exit: '4H 趋势翻转',
    manual_bias_exit: '人工切向平仓',
    mr_tp_mid: 'SCALP 回归止盈',
    mr_timeout_24h: 'SCALP 24h 超时',
    box_tp_fast: '箱体快止盈',
    box_tp_mid: '箱体中轴止盈',
    box_breakout_escape: '箱体变盘撤退',
    force_exit: '手动市价强平',
  };
  return map[reason] || reason;
}

export function fmtDuration(openDate?: string, closeDate?: string): string {
  if (!openDate) return '—';
  const start = Date.parse(openDate.replace(' ', 'T') + (openDate.includes('Z') ? '' : 'Z'));
  const end = closeDate
    ? Date.parse(closeDate.replace(' ', 'T') + (closeDate.includes('Z') ? '' : 'Z'))
    : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end)) return '—';
  const mins = Math.max(1, Math.round((end - start) / 60000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return `${h}h ${m}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}
