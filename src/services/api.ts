import { isLoopbackHost, isLoopbackOrPrivateLanHost } from '../utils/safeUrl';
import type {
  AlbumData,
  AuthStatus,
  ChihoWikiSearchResponse,
  CircleData,
  CollectionItem,
  CollectionsResponse,
  DifficultyIndex,
  EventMapDetail,
  EventsData,
  FriendItem,
  FriendVsResponse,
  GameOptionsData,
  LiveProxyPageResult,
  MaimaiRouteInfo,
  NewsFeedResponse,
  NewsRegion,
  PlayerProfile,
  PlayRecord,
  RatingBreakdown,
  ServerId,
  ServerState,
  ShopData,
  SongDetailInfo,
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
    if (parsed.username || parsed.password) return '';
    if (parsed.protocol === 'https:') {
      return `${parsed.protocol}//${parsed.host}`;
    }
    // Allow cleartext http:// ONLY for loopback or RFC1918 private LAN PC servers (block public cleartext http://)
    if (parsed.protocol === 'http:' && isLoopbackOrPrivateLanHost(parsed.hostname)) {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return '';
  } catch {
    return '';
  }
}

export function isCleartextLanBackend(rawUrl: string): boolean {
  const normalized = normalizeBackendBaseUrl(rawUrl);
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' && !isLoopbackHost(parsed.hostname);
  } catch {
    return false;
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
  const isLogout = url === '/api/auth/logout';

  // On native Android (https://localhost WebView with allowMixedContent: false),
  // route optional LAN http:// PC backend calls via CapacitorHttp so WebView stays strictly HTTPS.
  if (isNativeApp() && base && base.startsWith('http://')) {
    const { nativeHttpRequest } = await import('../native/nativeHttp');
    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'maiterial-net',
      Origin: window.location.origin,
      ...(storedSid ? { 'X-Maiterial-Session': storedSid } : {}),
    };
    if (init?.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
      Object.assign(reqHeaders, init.headers as Record<string, string>);
    }
    const nativeRes = await nativeHttpRequest({
      url: fullUrl,
      method: (init?.method as 'GET' | 'POST' | undefined) || 'GET',
      headers: reqHeaders,
      data: typeof init?.body === 'string' ? init.body : undefined,
      disableRedirects: true,
      responseType: 'text',
      timeoutMs: 15000,
    });
    if (isLogout) {
      sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } else {
      const nextSid = nativeRes.headers['x-maiterial-session'];
      if (nextSid && /^[a-f0-9]{48}$/.test(nextSid)) {
        sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, nextSid);
      }
    }
    let data: { error?: string } | T;
    try {
      data = JSON.parse(nativeRes.data);
    } catch {
      if (nativeRes.status < 200 || nativeRes.status >= 300) {
        throw new Error(`Request failed (${nativeRes.status})`);
      }
      throw new Error('BACKEND_NOT_CONFIGURED');
    }
    if (nativeRes.status < 200 || nativeRes.status >= 300) {
      throw new Error((data as { error?: string })?.error || `Request failed (${nativeRes.status})`);
    }
    return rewriteAssetUrlsDeep(data as T, base);
  }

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
    if (isLogout) {
      sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } else {
      const nextSid = res.headers.get('X-Maiterial-Session');
      if (nextSid && /^[a-f0-9]{48}$/.test(nextSid)) {
        sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, nextSid);
      }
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
    return {
      ok: false,
      error:
        'Use https:// for remote servers (cleartext http:// is allowed only for localhost or private LAN IPs like 192.168.x.x).',
    };
  }
  try {
    let ok = false;
    let status = 0;
    let data: { ok?: boolean; service?: string } = {};

    if (isNativeApp() && base.startsWith('http://')) {
      const { nativeHttpRequest } = await import('../native/nativeHttp');
      const nativeRes = await nativeHttpRequest({
        url: `${base}/api/health`,
        method: 'GET',
        headers: { 'X-Requested-With': 'maiterial-net', Origin: window.location.origin },
        disableRedirects: true,
        responseType: 'text',
        timeoutMs: 6000,
      });
      status = nativeRes.status;
      ok = status >= 200 && status < 300;
      try {
        data = JSON.parse(nativeRes.data) as { ok?: boolean; service?: string };
      } catch {
        data = {};
      }
    } else {
      const res = await fetch(`${base}/api/health`, {
        headers: { 'X-Requested-With': 'maiterial-net' },
        signal: AbortSignal.timeout(6000),
      });
      status = res.status;
      ok = res.ok;
      data = await res.json().catch(() => ({}));
    }

    if (!ok || data?.ok !== true || data?.service !== 'maiterial-net-bff') {
      return {
        ok: false,
        error: !ok
          ? `Server responded with HTTP ${status}.`
          : 'Target server did not identify as a valid Maiterial Net BFF.',
      };
    }
    return { ok: true, service: data.service };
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
    autoSwitch?: boolean,
    autoRelogin = false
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
      body: JSON.stringify({ sid, password, retention, serverId, autoSwitch, autoRelogin }),
    }),

  keepaliveSession: () =>
    fetchJson<{ ok: boolean; active: boolean; expired?: boolean }>('/api/auth/keepalive', {
      method: 'POST',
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

  logout: async () => {
    try {
      return await fetchJson<{ ok: boolean; mode: 'demo' }>('/api/auth/logout', {
        method: 'POST',
      });
    } finally {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      }
    }
  },

  getProfile: () => fetchJson<PlayerProfile>('/api/profile'),

  getRating: () => fetchJson<RatingBreakdown>('/api/rating'),

  getSongs: (diff: string | number = 'all') =>
    fetchJson<{ source: 'live' | 'demo'; songs: SongScore[] }>(`/api/songs?diff=${diff}`),

  getSongDetail: (idx: string, title?: string) =>
    fetchJson<SongDetailInfo>(
      `/api/songs/detail?idx=${encodeURIComponent(idx)}${title ? `&title=${encodeURIComponent(title)}` : ''}`
    ),

  toggleFavoriteSong: (payload: {
    title: string;
    artist?: string;
    genre?: string;
    isFavorite: boolean;
    favoriteAction?: string;
    favoriteFields?: Record<string, string>;
  }) =>
    fetchJson<{ ok: boolean; isFavorite: boolean; message: string }>('/api/songs/favorite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRecords: () => fetchJson<{ source: 'live' | 'demo'; records: PlayRecord[] }>('/api/records'),

  getAlbum: () => fetchJson<AlbumData>('/api/album'),

  getRecordDetail: (idx: string) =>
    fetchJson<Partial<PlayRecord>>(`/api/records/${encodeURIComponent(idx)}`),

  getFriends: () => fetchJson<{ source: 'live' | 'demo'; friends: FriendItem[] }>('/api/friends'),

  getFriendVs: (idx: string, diff: DifficultyIndex = 3) =>
    fetchJson<FriendVsResponse>(
      `/api/friends/vs?idx=${encodeURIComponent(idx)}&diff=${diff}`
    ),

  getCollections: () => fetchJson<CollectionsResponse>('/api/collections'),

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
    detailIdx?: string;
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
      ...(params.detailIdx ? { detailIdx: params.detailIdx } : {}),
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

  getNews: (region: NewsRegion, refresh = false, customBridgeUrl?: string) => {
    const bridge =
      region === 'intl'
        ? (customBridgeUrl ??
            (typeof window !== 'undefined'
              ? localStorage.getItem('mdxm_intl_fb_bridge_url') || ''
              : ''))
            .trim()
        : '';
    const qs = new URLSearchParams({ region });
    if (refresh) qs.set('refresh', '1');
    if (bridge) qs.set('bridgeUrl', bridge);
    return fetchJson<NewsFeedResponse>(`/api/news?${qs.toString()}`);
  },

  inspectProxyPage: (path: string) =>
    fetchJson<LiveProxyPageResult>(`/api/proxy/page?path=${encodeURIComponent(path)}`),
};
