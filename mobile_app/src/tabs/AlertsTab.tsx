// free signals: https://194-242-56-10.sslip.io/m/gh
import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Copy,
  KeyRound,
  Mail,
  Plus,
  Radio,
  Save,
  Shield,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ConnectionHealth, ConnectionProfile, PriceAlertRule } from '../types';
import { fmtPrice } from '../utils/format';
import { hapticMedium, hapticSuccess, hapticTap } from '../services/haptics';

interface AlertsTabProps {
  profile: ConnectionProfile;
  health: ConnectionHealth;
  alertsSynced: boolean;
  alerts: PriceAlertRule[];
  onSaveProfile: (next: ConnectionProfile) => Promise<void>;
  onResetProfile: () => Promise<void>;
  onUpdateAlerts: (rules: PriceAlertRule[]) => Promise<void>;
  onToast: (msg: string) => void;
}

const CONTRACTS = ['BTC_USDT', 'ETH_USDT', 'SOL_USDT', 'XAU_USDT', 'MSTR_USDT', 'QQQ_USDT'];

export const AlertsTab: React.FC<AlertsTabProps> = ({
  profile,
  health,
  alertsSynced,
  alerts,
  onSaveProfile,
  onResetProfile,
  onUpdateAlerts,
  onToast,
}) => {
  const [form, setForm] = useState<ConnectionProfile>({ ...profile });
  const [saving, setSaving] = useState(false);

  const [newContract, setNewContract] = useState('BTC_USDT');
  const [newOp, setNewOp] = useState<'<=' | '>='>('<=');
  const [newPrice, setNewPrice] = useState('');
  const [newNote, setNewNote] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    hapticMedium();
    setSaving(true);
    try {
      await onSaveProfile(form);
      hapticSuccess();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDemo = async () => {
    hapticMedium();
    const next = { ...form, demoMode: !form.demoMode };
    setForm(next);
    await onSaveProfile(next);
  };

  const handleAddAlert = async () => {
    const px = Number(newPrice);
    if (!px || Number.isNaN(px) || px <= 0) {
      onToast('请输入有效的目标触发价格');
      return;
    }
    hapticTap();
    const rule: PriceAlertRule = {
      id: `alert-${Date.now()}`,
      contract: newContract,
      op: newOp,
      price: px,
      title: `${newContract.replace('_USDT', '')} ${newOp} ${fmtPrice(px)}`,
      note: newNote.trim() || '关注关键价位与结构位',
      triggered: false,
    };
    await onUpdateAlerts([rule, ...alerts]);
    setNewPrice('');
    setNewNote('');
    onToast('已添加价格警报规则');
  };

  const handleDeleteAlert = async (id: string) => {
    hapticTap();
    await onUpdateAlerts(alerts.filter((a) => a.id !== id));
  };

  const handleCopyAlertsJson = async () => {
    const payload = alerts.map(({ contract, op, price, title, note, triggered }) => ({
      contract,
      op,
      price,
      title,
      note,
      triggered,
    }));
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      onToast('已复制标准 user_data/alerts.json 配置');
    } catch {
      onToast('请手动复制警报规则');
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Live Connectivity Latency Banner */}
      <section className="card-obsidian p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Radio className="w-4 h-4 text-[#22D3EE]" />
            节点连接状态
          </div>
          <button
            onClick={handleToggleDemo}
            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border craft-transition ${
              form.demoMode
                ? 'bg-[#A855F7]/20 text-[#D8B4FE] border-[#A855F7]/50'
                : 'bg-white/[0.04] text-[#8B949E] border-white/[0.1]'
            }`}
          >
            {form.demoMode ? '演示模式 · 已开启' : '切换演示模式'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#090C10] border border-white/[0.07] p-3">
            <div className="text-[10px] text-[#8B949E]">Freqtrade (:18080)</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs font-num font-semibold">
              {health.freqtradeOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#00D68F]" />
                  <span className="text-[#00D68F]">Online</span>
                  <span className="text-[#8B949E] font-normal">
                    · {health.freqtradeLatencyMs ?? 0}ms
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#FF4D6A]" />
                  <span className="text-[#FF4D6A]">Offline</span>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[#090C10] border border-white/[0.07] p-3">
            <div className="text-[10px] text-[#8B949E]">Bias Panel (:18081)</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs font-num font-semibold">
              {health.biasOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#00D68F]" />
                  <span className="text-[#00D68F]">Online</span>
                  <span className="text-[#8B949E] font-normal">
                    · {health.biasLatencyMs ?? 0}ms
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#FF4D6A]" />
                  <span className="text-[#FF4D6A]">Offline</span>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Connection Profiles Form (Android Keystore Encrypted) */}
      <form onSubmit={handleSave} className="card-obsidian p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold">
            <KeyRound className="w-4 h-4 text-[#22D3EE]" />
            私网节点配置（Android Keystore 加密存储）
          </div>
          <Shield className="w-4 h-4 text-[#00D68F]" />
        </div>

        <p className="text-[11px] text-[#8B949E] leading-relaxed">
          支持 EasyTier / Tailscale / ZeroTier 或局域网私网 IP，所有凭据仅在本地硬件安全库加密保存，代码内零硬编码。
        </p>

        <div className="space-y-2.5">
          <label className="block">
            <span className="text-[10px] text-[#8B949E]">Freqtrade Engine URL (:18080)</span>
            <input
              type="text"
              placeholder="例如 http://100.64.0.10:18080"
              value={form.freqtradeUrl}
              onChange={(e) => setForm((f) => ({ ...f, freqtradeUrl: e.target.value }))}
              className="mt-1 w-full rounded-xl bg-[#090C10] border border-white/[0.1] px-3 py-2 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-[#8B949E]">FreqUI 用户名</span>
              <input
                type="text"
                placeholder="trader"
                value={form.freqtradeUsername}
                onChange={(e) => setForm((f) => ({ ...f, freqtradeUsername: e.target.value }))}
                className="mt-1 w-full rounded-xl bg-[#090C10] border border-white/[0.1] px-3 py-2 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-[#8B949E]">FreqUI 密码</span>
              <input
                type="password"
                placeholder="••••••••"
                value={form.freqtradePassword}
                onChange={(e) => setForm((f) => ({ ...f, freqtradePassword: e.target.value }))}
                className="mt-1 w-full rounded-xl bg-[#090C10] border border-white/[0.1] px-3 py-2 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[10px] text-[#8B949E]">Bias Panel URL (:18081)</span>
            <input
              type="text"
              placeholder="例如 http://100.64.0.10:18081"
              value={form.biasPanelUrl}
              onChange={(e) => setForm((f) => ({ ...f, biasPanelUrl: e.target.value }))}
              className="mt-1 w-full rounded-xl bg-[#090C10] border border-white/[0.1] px-3 py-2 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
            />
          </label>

          <label className="block">
            <span className="text-[10px] text-[#8B949E]">Bias Panel X-Token 控制口令</span>
            <input
              type="password"
              placeholder="输入 BIAS_PANEL_TOKEN"
              value={form.biasPanelToken}
              onChange={(e) => setForm((f) => ({ ...f, biasPanelToken: e.target.value }))}
              className="mt-1 w-full rounded-xl bg-[#090C10] border border-white/[0.1] px-3 py-2 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
            />
          </label>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-[#22D3EE] text-[#090C10] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] craft-transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? '验证并加密保存...' : '加密保存并测试连接'}
          </button>
          <button
            type="button"
            onClick={async () => {
              hapticTap();
              await onResetProfile();
              setForm({
                freqtradeUrl: '',
                freqtradeUsername: '',
                freqtradePassword: '',
                biasPanelUrl: '',
                biasPanelToken: '',
                demoMode: false,
              });
            }}
            className="px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-[#8B949E]"
          >
            清空
          </button>
        </div>
      </form>

      {/* 3. Price Alert Rules & QQ Mail Indicator */}
      <section className="card-obsidian p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Bell className="w-4 h-4 text-[#F59E0B]" />
            <span>价格警报规则</span>
            <span className="text-[10px] font-num font-normal px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8B949E]">
              alerts.json
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px]">
            <Mail className="w-3.5 h-3.5 text-[#00D68F]" />
            <span className="text-[#8B949E]">
              {alertsSynced ? '后端已同步' : 'QQ Mail 守护就绪'}
            </span>
          </div>
        </div>

        {/* Add Rule Bar */}
        <div className="rounded-xl bg-[#090C10] border border-white/[0.07] p-2.5 space-y-2">
          <div className="grid grid-cols-12 gap-1.5">
            <select
              value={newContract}
              onChange={(e) => setNewContract(e.target.value)}
              className="col-span-5 rounded-lg bg-[#11161F] border border-white/[0.1] px-2 py-1.5 text-xs font-num text-[#F0F6FC]"
            >
              {CONTRACTS.map((c) => (
                <option key={c} value={c}>
                  {c.replace('_USDT', '')}
                </option>
              ))}
            </select>
            <select
              value={newOp}
              onChange={(e) => setNewOp(e.target.value as '<=' | '>=')}
              className="col-span-3 rounded-lg bg-[#11161F] border border-white/[0.1] px-2 py-1.5 text-xs font-num text-[#F0F6FC]"
            >
              <option value="<=">&le; 跌破</option>
              <option value=">=">&ge; 突破</option>
            </select>
            <input
              type="number"
              step="any"
              placeholder="目标价"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              className="col-span-4 rounded-lg bg-[#11161F] border border-white/[0.1] px-2 py-1.5 text-xs font-num text-[#F0F6FC] placeholder:text-[#64748B]"
            />
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="备注操作提示（如：抵达日线目标位 T1）"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              className="flex-1 rounded-lg bg-[#11161F] border border-white/[0.1] px-2.5 py-1.5 text-xs text-[#F0F6FC] placeholder:text-[#64748B]"
            />
            <button
              type="button"
              onClick={handleAddAlert}
              className="px-3 py-1.5 rounded-lg bg-[#F59E0B]/20 border border-[#F59E0B]/45 text-[#F59E0B] text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              添加
            </button>
          </div>
        </div>

        {/* Alert Rules List */}
        {alerts.length === 0 ? (
          <div className="text-center py-4 text-xs text-[#8B949E]">
            暂无价格警报，添加规则后可配合后台 QQ 邮箱 24h 盯盘推送。
          </div>
        ) : (
          <div className="space-y-2">
            {alerts.map((rule) => (
              <div
                key={rule.id}
                className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-num font-bold text-xs text-[#F0F6FC]">
                      {rule.contract.replace('_USDT', '')} {rule.op} {fmtPrice(rule.price)}
                    </span>
                    {rule.triggered ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00D68F]/15 text-[#00D68F] flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3" />
                        已触发
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#F59E0B]">
                        监控中
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8B949E] truncate mt-0.5">
                    {rule.note || rule.title}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteAlert(rule.id)}
                  className="p-1.5 rounded-lg text-[#8B949E] hover:text-[#FF4D6A]"
                  aria-label="删除警报"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={handleCopyAlertsJson}
              className="w-full py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] text-[#8B949E] flex items-center justify-center gap-1.5 hover:text-[#F0F6FC]"
            >
              <Copy className="w-3.5 h-3.5" />
              导出 / 复制为后端 user_data/alerts.json
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
