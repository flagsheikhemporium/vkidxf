import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { ConnectionProfile, PriceAlertRule } from '../types';

/**
 * Native Android Keystore AES-256-GCM plugin implemented in
 * android/app/src/main/java/io/quantbias/cockpit/SecureCredentialsPlugin.java
 * Zero third-party GPL dependencies; falls back gracefully on web previews.
 */
interface SecureCredentialsPlugin {
  set(options: { key: string; value: string }): Promise<void>;
  get(options: { key: string }): Promise<{ value: string | null }>;
  remove(options: { key: string }): Promise<void>;
}

const SecureCredentials = registerPlugin<SecureCredentialsPlugin>('SecureCredentials');

const PROFILE_KEY = 'qbe_connection_profile_v1';
const ALERTS_KEY = 'qbe_price_alerts_v1';

// ZERO hardcoded secrets, tokens, or private LAN IPs per MOBILE_APP_SPEC Section 5
export const EMPTY_PROFILE: ConnectionProfile = {
  freqtradeUrl: '',
  freqtradeUsername: '',
  freqtradePassword: '',
  biasPanelUrl: '',
  biasPanelToken: '',
  demoMode: false,
};

async function secureWrite(key: string, value: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await SecureCredentials.set({ key, value });
      return;
    } catch {
      // fallback to Capacitor Preferences if native plugin unavailable
    }
  }
  await Preferences.set({ key, value });
}

async function secureRead(key: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await SecureCredentials.get({ key });
      if (res && typeof res.value === 'string') return res.value;
    } catch {
      // fallback
    }
  }
  const { value } = await Preferences.get({ key });
  return value;
}

export async function loadProfile(): Promise<ConnectionProfile> {
  try {
    const raw = await secureRead(PROFILE_KEY);
    if (!raw) return { ...EMPTY_PROFILE };
    const parsed = JSON.parse(raw) as Partial<ConnectionProfile>;
    return {
      freqtradeUrl: parsed.freqtradeUrl ?? '',
      freqtradeUsername: parsed.freqtradeUsername ?? '',
      freqtradePassword: parsed.freqtradePassword ?? '',
      biasPanelUrl: parsed.biasPanelUrl ?? '',
      biasPanelToken: parsed.biasPanelToken ?? '',
      demoMode: Boolean(parsed.demoMode),
    };
  } catch {
    return { ...EMPTY_PROFILE };
  }
}

export async function saveProfile(profile: ConnectionProfile): Promise<void> {
  await secureWrite(PROFILE_KEY, JSON.stringify(profile));
}

export async function clearProfile(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await SecureCredentials.remove({ key: PROFILE_KEY });
    } catch {
      // ignore
    }
  }
  await Preferences.remove({ key: PROFILE_KEY });
}

export async function loadLocalAlerts(): Promise<PriceAlertRule[]> {
  try {
    const { value } = await Preferences.get({ key: ALERTS_KEY });
    if (!value) return [];
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveLocalAlerts(rules: PriceAlertRule[]): Promise<void> {
  await Preferences.set({ key: ALERTS_KEY, value: JSON.stringify(rules) });
}
