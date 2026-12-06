import type {
  AlbumData,
  AuthStatus,
  ChihoWikiSearchResponse,
  CircleData,
  CollectionItem,
  EventMapDetail,
  EventsData,
  FriendItem,
  GameOptionsData,
  LiveProxyPageResult,
  MaimaiRouteInfo,
  PlayerProfile,
  PlayRecord,
  RatingBreakdown,
  ServerId,
  ServerState,
  ShopData,
  SongScore,
} from '../types/maimai';

const BACKEND_URL_STORAGE_KEY = 'mdxm_backend_url';
const SESSION_TOKEN_STORAGE_KEY = 'mdxm_session_token';

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function isUsingOnDeviceBackend(): boolean {
  return isNativeApp() && !getBackendBaseUrl();
}

let onDeviceBackendPromise: Promise<typeof import('../native/onDeviceBackend')> | null = null;
function loadOnDeviceBackend() {
  if (!onDeviceBackendPromise) {
    onDeviceBackendPromise = import('../native/onDeviceBackend');
  }
  return onDeviceBackendPromise;
}

export async function fetchOnDeviceDataUrl(url: string): Promise<string | null> {
  if (!isUsingOnDeviceBackend()) return null;
  const mod = await loadOnDeviceBackend();
  return mod.fetchOnDeviceImageAsDataUrl(url);
}

export function normalizeBackendBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

export function getBackendBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const saved = localStorage.getItem(BACKEND_URL_STORAGE_KEY) || '';
  return normalizeBackendBaseUrl(saved);
}

export function setBackendBaseUrl(raw: string): string {
  const normalized = normalizeBackendBaseUrl(raw);
  if (typeof window !== 'undefined') {
    if (normalized) {
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(BACKEND_URL_STORAGE_KEY);
    }
    sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
  }
  return normalized;
}

export function getStoredSessionToken(): string {
  if (typeof window === 'undefined') return '';
  return sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '';
}

export function resolveApiUrl(path: string): string {
  const base = getBackendBaseUrl();
  if (!base) return path;
  if (path.startsWith('/api/')) return `${base}${path}`;
  return path;
}

function rewriteAssetUrlsDeep<T>(value: T, base: string): T {
  if (!base || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return (value.startsWith('/api/asset?') ? `${base}${value}` : value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteAssetUrlsDeep(item, base)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = rewriteAssetUrlsDeep(v, base);
    }
    return out as T;
  }
  return value;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const base = getBackendBaseUrl();
  if (isNativeApp() && !base) {
    const mod = await loadOnDeviceBackend();
    return mod.handleOnDeviceApi<T>(url, init);
  }
  const fullUrl = resolveApiUrl(url);
  const storedSid = base ? getStoredSessionToken() : '';

  const res = await fetch(fullUrl, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'maiterial-net',
      ...(storedSid ? { 'X-Maiterial-Session': storedSid } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (base) {
    const nextSid = res.headers.get('X-Maiterial-Session');
    if (nextSid && /^[a-f0-9]{48}$/.test(nextSid)) {
      sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, nextSid);
    } else if (url === '/api/auth/logout') {
      sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`Request failed (${res.status})`);
    }
    // Capacitor WebView local static server returns index.html (200 text/html) for unknown /api/* paths
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return rewriteAssetUrlsDeep(data as T, base);
}

export async function testBackendHealth(rawUrl: string): Promise<{ ok: boolean; service?: string; error?: string }> {
  const base = normalizeBackendBaseUrl(rawUrl);
  if (!base) {
    return { ok: false, error: 'Enter a valid http:// or https:// server URL (e.g. http://192.168.1.50:3001).' };
  }
  try {
    const res = await fetch(`${base}/api/health`, {
      headers: { 'X-Requested-With': 'maiterial-net' },
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: `Server responded with HTTP ${res.status}.` };
    }
    return { ok: true, service: String(data.service || 'maiterial-net-bff') };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Maiterial Net server.',
    };
  }
}

export const maimaiApi = {
  getAuthStatus: () => fetchJson<AuthStatus>('/api/auth/status'),

  clearCache: () => fetchJson<{ ok: boolean }>('/api/cache/clear', { method: 'POST' }),

  getServers: () => fetchJson<ServerState>('/api/servers'),

  probeServers: (customOrigin?: string) =>
    fetchJson<ServerState>('/api/servers/probe', {
      method: 'POST',
      body: JSON.stringify({ customOrigin }),
    }),

  selectServer: (payload: {
    serverId: ServerId;
    customOrigin?: string;
    autoSwitch?: boolean;
  }) =>
    fetchJson<{ ok: boolean } & ServerState>('/api/servers/select', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autoSelectServer: (customOrigin?: string) =>
    fetchJson<{ ok: boolean; selectedServerId: ServerId; reason: string } & ServerState>(
      '/api/servers/auto-select',
      {
        method: 'POST',
        body: JSON.stringify({ customOrigin }),
      }
    ),

  loginWithSegaId: (
    sid: string,
    password: string,
    retention: boolean,
    serverId?: ServerId,
    autoSwitch?: boolean
  ) =>
    fetchJson<{
      ok: boolean;
      mode: 'live';
      serverId?: ServerId;
      switchedServer?: boolean;
      playerName?: string;
      connectedAt?: string;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ sid, password, retention, serverId, autoSwitch }),
    }),

  connectWithCookies: (
    cookieString: string,
    serverId?: ServerId,
    autoSwitch?: boolean,
    retention = true
  ) =>
    fetchJson<{
      ok: boolean;
      mode: 'live';
      serverId?: ServerId;
      switchedServer?: boolean;
      playerName?: string;
      connectedAt?: string;
    }>('/api/auth/cookie', {
      method: 'POST',
      body: JSON.stringify({ cookieString, serverId, autoSwitch, retention }),
    }),

  logout: () =>
    fetchJson<{ ok: boolean; mode: 'demo' }>('/api/auth/logout', {
      method: 'POST',
    }),

  getProfile: () => fetchJson<PlayerProfile>('/api/profile'),

  getRating: () => fetchJson<RatingBreakdown>('/api/rating'),

  getSongs: (diff: string | number = 'all') =>
    fetchJson<{ source: 'live' | 'demo'; songs: SongScore[] }>(`/api/songs?diff=${diff}`),

  getRecords: () => fetchJson<{ source: 'live' | 'demo'; records: PlayRecord[] }>('/api/records'),

  getAlbum: () => fetchJson<AlbumData>('/api/album'),

  getRecordDetail: (idx: string) =>
    fetchJson<Partial<PlayRecord>>(`/api/records/${encodeURIComponent(idx)}`),

  getFriends: () => fetchJson<{ source: 'live' | 'demo'; friends: FriendItem[] }>('/api/friends'),

  getCollections: () =>
    fetchJson<{ source: 'live' | 'demo'; collections: CollectionItem[] }>('/api/collections'),

  equipCollection: (payload: {
    id: string;
    category: string;
    idx?: string;
    token?: string;
    formAction?: string;
  }) =>
    fetchJson<{ ok: boolean; message: string }>('/api/collections/equip', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEvents: () => fetchJson<EventsData>('/api/events'),

  getEventMapDetail: (params: {
    id: string;
    type: 'Event' | 'Chiho';
    idx?: string;
    name?: string;
    currentKm?: number;
    totalKm?: number;
    completed?: boolean;
    version?: string;
  }) => {
    const qs = new URLSearchParams({
      id: params.id,
      type: params.type,
      ...(params.idx ? { idx: params.idx } : {}),
      ...(params.name ? { name: params.name } : {}),
      ...(typeof params.currentKm === 'number' ? { currentKm: String(params.currentKm) } : {}),
      ...(typeof params.totalKm === 'number' ? { totalKm: String(params.totalKm) } : {}),
      ...(typeof params.completed === 'boolean' ? { completed: params.completed ? '1' : '0' } : {}),
      ...(params.version ? { version: params.version } : {}),
    });
    return fetchJson<EventMapDetail>(`/api/events/map-detail?${qs.toString()}`);
  },

  searchChihoWiki: (params?: { version?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.version) qs.set('version', params.version);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<ChihoWikiSearchResponse>(`/api/events/chiho-wiki${suffix}`);
  },

  getShop: () => fetchJson<ShopData>('/api/shop'),

  exchangeShopItem: (payload: {
    itemId: string;
    formAction?: string;
    formFields?: Record<string, string>;
  }) =>
    fetchJson<{ ok: boolean; message: string; remainingMiles?: number }>('/api/shop/exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCircle: () => fetchJson<CircleData>('/api/circle'),

  voteCircleFesta: (teamId: string) =>
    fetchJson<{ ok: boolean; message: string }>('/api/circle/festa/vote', {
      method: 'POST',
      body: JSON.stringify({ teamId }),
    }),

  getOptions: () => fetchJson<GameOptionsData>('/api/options'),

  updateOptions: (payload: {
    values: Record<string, string>;
    formAction?: string;
    hiddenFields?: Record<string, string>;
  }) =>
    fetchJson<{ ok: boolean; message: string }>('/api/options/update', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePlayerName: (payload: { userName: string; token?: string }) =>
    fetchJson<{ ok: boolean; message: string }>('/api/options/username', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFriendRegistSkip: (payload: { userOption: string; token?: string }) =>
    fetchJson<{ ok: boolean; message: string }>('/api/options/friend-regist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeFavoriteSong: (payload: {
    id: string;
    orderId?: string;
    musicId?: string;
    token?: string;
    removeAction?: string;
  }) =>
    fetchJson<{ ok: boolean; message: string }>('/api/options/favorite/remove', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRoutes: () => fetchJson<{ routes: MaimaiRouteInfo[] }>('/api/routes'),

  inspectProxyPage: (path: string) =>
    fetchJson<LiveProxyPageResult>(`/api/proxy/page?path=${encodeURIComponent(path)}`),
};
