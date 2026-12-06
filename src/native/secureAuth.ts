import { registerPlugin } from '@capacitor/core';
import { isCapacitorNative } from './nativeHttp';
import type { ServerId } from '../types/maimai';

export interface StoredCookieEntry {
  value: string;
  secure: boolean;
  path: string;
  hostOnly: boolean;
}

export interface PersistedAuthSession {
  version: 1;
  serverId: ServerId;
  customOrigin: string;
  autoSwitch: boolean;
  playerName?: string;
  connectedAt?: string;
  retention: boolean;
  authKind: 'sega' | 'cookie';
  sid?: string;
  password?: string;
  cookies: Array<[string, Array<[string, StoredCookieEntry]>]>;
}

interface SecureAuthPluginInterface {
  save(options: { payload: string }): Promise<{ ok: boolean }>;
  load(): Promise<{ payload: string | null }>;
  clear(): Promise<{ ok: boolean }>;
}

const SecureAuth = registerPlugin<SecureAuthPluginInterface>('SecureAuth');

export async function savePersistedAuth(session: PersistedAuthSession): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await SecureAuth.save({ payload: JSON.stringify(session) });
  } catch {
    // Never crash login flow if Keystore write fails
  }
}

export async function loadPersistedAuth(): Promise<PersistedAuthSession | null> {
  if (!isCapacitorNative()) return null;
  try {
    const res = await SecureAuth.load();
    if (!res?.payload || typeof res.payload !== 'string') return null;
    const parsed = JSON.parse(res.payload) as Partial<PersistedAuthSession>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cookies)) return null;
    return parsed as PersistedAuthSession;
  } catch {
    return null;
  }
}

export async function clearPersistedAuth(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await SecureAuth.clear();
  } catch {
    // ignore
  }
}
