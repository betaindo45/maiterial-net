import { registerPlugin } from '@capacitor/core';
import { isCapacitorNative } from './nativeHttp';
import type { ServerId } from '../types/maimai';

export interface StoredCookieEntry {
  name: string;
  value: string;
  secure: boolean;
  path: string;
  hostOnly: boolean;
  expiresAt?: number;
}

/**
 * Persisted live session stored encrypted in Android Keystore (AES-256-GCM) via SecureAuthPlugin.
 * Default is cookies-only; `savedSid`/`savedPassword` are ONLY stored if the user explicitly opts into
 * auto re-sign-in fallback on Android, and are always cleared on Disconnect & Forget.
 */
export interface PersistedAuthSession {
  version: 2;
  serverId: ServerId;
  customOrigin: string;
  autoSwitch: boolean;
  playerName?: string;
  connectedAt?: string;
  retention: boolean;
  authKind: 'sega' | 'cookie';
  cookies: Array<[string, Array<[string, StoredCookieEntry]>]>;
  autoRelogin?: boolean;
  savedSid?: string;
  savedPassword?: string;
}

interface SecureAuthPluginInterface {
  save(options: { payload: string }): Promise<{ ok: boolean }>;
  load(): Promise<{ payload: string | null }>;
  clear(): Promise<{ ok: boolean }>;
}

const SecureAuth = registerPlugin<SecureAuthPluginInterface>('SecureAuth');

// Serialize all save/clear operations so an in-flight save can never overwrite a subsequent logout clear.
let storageQueue: Promise<void> = Promise.resolve();
let storageMutationSeq = 0;

function enqueueStorageOp(op: () => Promise<void>): Promise<void> {
  const next = storageQueue.then(op, op);
  storageQueue = next.catch(() => {});
  return next;
}

export async function savePersistedAuth(session: PersistedAuthSession): Promise<void> {
  if (!isCapacitorNative()) return;
  const mySeq = ++storageMutationSeq;
  return enqueueStorageOp(async () => {
    // If a newer save or clear was queued while we waited, skip this stale write.
    if (mySeq !== storageMutationSeq) return;
    try {
      await SecureAuth.save({ payload: JSON.stringify(session) });
    } catch {
      // Never crash login flow if Keystore write fails
    }
  });
}

export async function loadPersistedAuth(): Promise<PersistedAuthSession | null> {
  if (!isCapacitorNative()) return null;
  try {
    const res = await SecureAuth.load();
    if (!res?.payload || typeof res.payload !== 'string') return null;
    const parsed = JSON.parse(res.payload) as Partial<PersistedAuthSession>;
    // Strictly require v2 cookies-only schema; discard any legacy v1 blobs cleanly
    if (!parsed || parsed.version !== 2 || !Array.isArray(parsed.cookies)) {
      await clearPersistedAuth();
      return null;
    }
    return parsed as PersistedAuthSession;
  } catch {
    return null;
  }
}

export async function clearPersistedAuth(): Promise<void> {
  if (!isCapacitorNative()) return;
  ++storageMutationSeq;
  return enqueueStorageOp(async () => {
    try {
      await SecureAuth.clear();
    } catch {
      // ignore
    }
  });
}
