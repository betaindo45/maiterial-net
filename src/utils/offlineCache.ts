import type {
  AlbumData,
  CircleData,
  CollectionItem,
  EventsData,
  FriendItem,
  GameOptionsData,
  PlayerProfile,
  PlayRecord,
  RatingBreakdown,
  ServerId,
  ShopData,
  SongScore,
  TourMemberFormationData,
} from '../types/maimai';

const DB_NAME = 'maiterial_net_offline';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const LIVE_SNAPSHOT_KEY = 'live_snapshot_v1';

export interface LiveOfflineSnapshot {
  savedAt: string;
  fullSyncedAt?: string;
  serverId?: ServerId;
  profile?: PlayerProfile;
  rating?: RatingBreakdown;
  songs?: SongScore[];
  records?: PlayRecord[];
  album?: AlbumData;
  events?: EventsData;
  shop?: ShopData;
  circle?: CircleData;
  friends?: FriendItem[];
  collections?: CollectionItem[];
  tourMembers?: TourMemberFormationData;
  options?: GameOptionsData;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLiveSnapshot(): Promise<LiveOfflineSnapshot | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(LIVE_SNAPSHOT_KEY);
      req.onsuccess = () => {
        const val = req.result as LiveOfflineSnapshot | undefined;
        resolve(val && val.profile ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLiveSnapshotPatch(
  patch: Partial<Omit<LiveOfflineSnapshot, 'savedAt'>>
): Promise<LiveOfflineSnapshot | null> {
  const db = await openCacheDb();
  if (!db) return null;
  const existing = (await loadLiveSnapshot()) || { savedAt: new Date().toISOString() };
  const merged: LiveOfflineSnapshot = {
    ...existing,
    ...patch,
    savedAt: new Date().toISOString(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(merged, LIVE_SNAPSHOT_KEY);
      req.onsuccess = () => resolve(merged);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearLiveSnapshot(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(LIVE_SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function formatRelativeSyncTime(iso?: string): string {
  if (!iso) return 'previously';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'previously';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}
