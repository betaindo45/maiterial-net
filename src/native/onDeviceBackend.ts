import * as cheerio from 'cheerio';
import {
  enrichEventMapDetailWithGamerch,
  mergeScoreBadgesFromLibrary,
  parseCircleData,
  parseCollections,
  parseEventMapDetail,
  parseEventsData,
  parseFriendsPage,
  parseFriendVsPage,
  parseGenericMaimaiPage,
  parseHomeAndPlayerData,
  parseMusicDetail,
  parseMusicList,
  parsePhotoAlbum,
  parsePlaylogDetail,
  parseRatingTargetMusic,
  parseRecentRecords,
  parseShopData,
  parseTourMembersPage,
  parseUserOptions,
} from '../../server/parser';
import {
  buildDemoAlbum,
  buildDemoAllSongs,
  buildDemoFriends,
  buildDemoFriendVs,
  buildDemoProfile,
  buildDemoRatingBreakdown,
  buildDemoRecords,
  buildDemoSongDetail,
  DEMO_CIRCLE,
  DEMO_COLLECTIONS,
  DEMO_EVENTS,
  DEMO_OPTIONS,
  DEMO_SHOP,
  DEMO_TOUR_MEMBERS,
} from '../../server/demoData';
import { MAIMAI_ROUTES } from '../../server/routesMap';
import { fetchOfficialNewsOnDevice } from './browserNewsFeed';
import {
  getAuthProgress,
  registerAuthCancelHandler,
  setAuthProgress,
} from '../services/authProgress';
import {
  enrichFavoriteSong,
  enrichPlayRecord,
  enrichSongScore,
  ensureCatalogLoaded,
  getActiveNewVersionLabel,
  getCatalogChartTotals,
  getCatalogMeta,
} from './browserSongCatalog';
import {
  ensureGamerchIndexLoaded,
  lookupChihoFromGamerch,
  searchGamerchChihosByVersion,
} from './browserChihoCatalog';
import { nativeFetchImageAsDataUrl, nativeHttpRequest } from './nativeHttp';
import {
  clearPersistedAuth,
  loadPersistedAuth,
  savePersistedAuth,
  type PersistedAuthSession,
} from './secureAuth';
import type {
  DifficultyIndex,
  FriendItem,
  ServerConfigItem,
  ServerHealthStatus,
  ServerId,
  ServerState,
} from '../types/maimai';

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const AUTH_ORIGIN = 'https://lng-tgk-aime-gw.am-all.net';
const PAGE_CACHE_TTL_MS = 1000 * 60 * 5;
const MIN_REQUEST_INTERVAL_MS = 350;
const MAX_PAGE_CACHE = 60;
const MAX_PAGE_CACHE_ENTRY_CHARS = 2 * 1024 * 1024;
const MAX_IMAGE_CACHE = 80;
const MAX_COOKIES_PER_DOMAIN = 60;
const MAX_COOKIE_DOMAINS = 12;

const BUILTIN_UPSTREAM_HOSTS = new Set([
  'maimaidx-eng.com',
  'maimaidx.jp',
  'lng-tgk-aime-gw.am-all.net',
  'gw.sega.jp',
  'my-aime.net',
  'sega.jp',
  'www.sega.jp',
  'maimai.sega.com',
  'maimai.sega.jp',
]);

const ALLOWED_IMAGE_CDN_HOSTS = new Set([
  'dp4p6x0xfi5o9.cloudfront.net',
  'maimaidx-eng.com',
  'maimaidx.jp',
]);

const RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_COOKIE_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const UNSAFE_HEADER_CHARS_RE = /[\r\n\0]/;

const PUBLIC_SUFFIX_2L = new Set([
  'co.jp',
  'ne.jp',
  'or.jp',
  'go.jp',
  'ac.jp',
  'co.uk',
  'org.uk',
  'com.au',
  'com.sg',
  'com.tw',
  'com.hk',
  'com.cn',
  'co.kr',
  'co.id',
]);

interface ServerDef {
  id: ServerId;
  name: string;
  region: string;
  origin: string;
  siteId: string;
  backUrl: string;
  description: string;
}

const BUILTIN_SERVERS: Record<Exclude<ServerId, 'custom'>, ServerDef> = {
  intl: {
    id: 'intl',
    name: 'International Portal (INTL)',
    region: 'INTL (Global / SEA)',
    origin: 'https://maimaidx-eng.com',
    siteId: 'maimaidxex',
    backUrl: 'https://maimai.sega.com/',
    description: 'Official English international portal (maimaidx-eng.com)',
  },
  jp: {
    id: 'jp',
    name: 'Japan Domestic Portal (JP)',
    region: 'JP (Japan Domestic)',
    origin: 'https://maimaidx.jp',
    siteId: 'maimaidx',
    backUrl: 'https://maimai.sega.jp/',
    description: 'Official Japanese domestic portal (maimaidx.jp)',
  },
  demo: {
    id: 'demo',
    name: 'Local Demo Sandbox',
    region: 'ON-DEVICE',
    origin: 'local://demo',
    siteId: 'demo',
    backUrl: '/',
    description: 'Built-in offline preview with official arcade-songs jackets & metadata',
  },
};

interface CookieRecord {
  name: string;
  value: string;
  secure: boolean;
  path: string;
  hostOnly: boolean;
  expiresAt?: number;
}

interface HealthRec {
  health: ServerHealthStatus;
  latencyMs?: number;
  statusNote?: string;
}

interface OnDeviceState {
  authEpoch: number;
  serverId: ServerId;
  customOrigin: string;
  autoSwitch: boolean;
  lastSwitchReason?: string;
  cookies: Map<string, Map<string, CookieRecord>>;
  cookiesDirty: boolean;
  authenticated: boolean;
  mode: 'live' | 'demo';
  retention: boolean;
  autoRelogin: boolean;
  savedSid?: string;
  savedPassword?: string;
  authKind?: 'sega' | 'cookie';
  playerName?: string;
  connectedAt?: string;
  lastError?: string;
  discoveredPaths: Set<string>;
  pageCache: Map<string, { html: string; fetchedAt: number }>;
  imageCache: Map<string, string>;
  queue: Promise<unknown>;
  lastRequestAt: number;
  healthMap: Map<string, HealthRec>;
  // Demo mutable preview state
  demoShopOwned: Set<string>;
  demoMilesDelta: number;
  demoFestaVote?: string;
  demoOptionOverrides: Record<string, string>;
  demoPlayerNameOverride?: string;
  demoFriendRegistOverride?: string;
  demoRemovedFavorites: Set<string>;
  demoAddedFavorites: Map<string, { id: string; title: string; artist?: string; genre: string }>;
  demoEquipped: Map<string, string>;
}

const state: OnDeviceState = {
  authEpoch: 1,
  serverId: 'intl',
  customOrigin: '',
  autoSwitch: true,
  cookies: new Map(),
  cookiesDirty: false,
  authenticated: false,
  mode: 'demo',
  retention: false,
  autoRelogin: false,
  discoveredPaths: new Set(),
  pageCache: new Map(),
  imageCache: new Map(),
  queue: Promise.resolve(),
  lastRequestAt: 0,
  healthMap: new Map(),
  demoShopOwned: new Set(),
  demoMilesDelta: 0,
  demoOptionOverrides: {},
  demoRemovedFavorites: new Set(),
  demoAddedFavorites: new Map(),
  demoEquipped: new Map(),
};

let restorePromise: Promise<void> | null = null;

// Cancel handler for the visible "Connecting / Reconnecting to NET..." popup/scene:
// aborts in-flight recovery via authEpoch and switches cleanly to Demo Mode without wiping saved credentials.
registerAuthCancelHandler(() => {
  state.authEpoch += 1;
  state.authenticated = false;
  state.mode = 'demo';
  state.pageCache.clear();
});

function serializeCookies(): Array<[string, Array<[string, CookieRecord]>]> {
  const out: Array<[string, Array<[string, CookieRecord]>]> = [];
  const now = Date.now();
  for (const [host, jar] of state.cookies.entries()) {
    const validEntries: Array<[string, CookieRecord]> = [];
    for (const [k, rec] of jar.entries()) {
      if (rec.expiresAt !== undefined && rec.expiresAt <= now) continue;
      validEntries.push([k, rec]);
    }
    if (validEntries.length > 0) out.push([host, validEntries]);
  }
  return out;
}

async function persistSessionIfRemembered(expectedEpoch: number, force = false): Promise<void> {
  if (state.authEpoch !== expectedEpoch) return;
  if (!state.authenticated || state.mode !== 'live' || !state.retention) return;
  if (!force && !state.cookiesDirty) return;
  state.cookiesDirty = false;
  const payload: PersistedAuthSession = {
    version: 2,
    serverId: state.serverId,
    customOrigin: state.customOrigin,
    autoSwitch: state.autoSwitch,
    playerName: state.playerName,
    connectedAt: state.connectedAt,
    retention: true,
    authKind: state.authKind || 'cookie',
    cookies: serializeCookies(),
    ...(state.autoRelogin && state.savedSid && state.savedPassword
      ? {
          autoRelogin: true,
          savedSid: state.savedSid,
          savedPassword: state.savedPassword,
        }
      : {}),
  };
  await savePersistedAuth(payload);
}

async function teardownLiveSession(): Promise<void> {
  state.authEpoch++;
  state.authenticated = false;
  state.mode = 'demo';
  state.retention = false;
  state.autoRelogin = false;
  state.savedSid = undefined;
  state.savedPassword = undefined;
  state.authKind = undefined;
  state.playerName = undefined;
  state.connectedAt = undefined;
  state.cookies.clear();
  state.cookiesDirty = false;
  state.imageCache.clear();
  invalidateCache();
  await clearPersistedAuth();
}

async function ensureSessionRestored(): Promise<void> {
  if (restorePromise) return restorePromise;
  restorePromise = (async () => {
    const saved = await loadPersistedAuth();
    if (!saved || !saved.retention) return;

    const validIds: ServerId[] = ['intl', 'jp', 'custom'];
    if (validIds.includes(saved.serverId)) {
      state.serverId = saved.serverId;
    }
    state.customOrigin = normalizeCustomOrigin(saved.customOrigin);
    if (state.serverId === 'custom' && !state.customOrigin) {
      state.serverId = 'intl';
    }
    state.autoSwitch = Boolean(saved.autoSwitch ?? true);
    state.retention = true;
    state.autoRelogin = Boolean(saved.autoRelogin && saved.savedSid && saved.savedPassword);
    state.savedSid = state.autoRelogin ? saved.savedSid : undefined;
    state.savedPassword = state.autoRelogin ? saved.savedPassword : undefined;
    state.authKind = saved.authKind || 'cookie';
    state.playerName = saved.playerName;
    state.connectedAt = saved.connectedAt;

    const now = Date.now();
    state.cookies.clear();
    for (const [host, entries] of saved.cookies || []) {
      if (!host || !Array.isArray(entries) || state.cookies.size >= MAX_COOKIE_DOMAINS) continue;
      const jar = new Map<string, CookieRecord>();
      for (const [key, rec] of entries) {
        if (jar.size >= MAX_COOKIES_PER_DOMAIN) break;
        if (
          key &&
          rec &&
          typeof rec.name === 'string' &&
          SAFE_COOKIE_NAME_RE.test(rec.name) &&
          typeof rec.value === 'string' &&
          !UNSAFE_HEADER_CHARS_RE.test(rec.value)
        ) {
          if (typeof rec.expiresAt === 'number' && rec.expiresAt <= now) continue;
          jar.set(key, {
            name: rec.name,
            value: rec.value,
            secure: Boolean(rec.secure),
            path: typeof rec.path === 'string' && rec.path.startsWith('/') ? rec.path : '/',
            hostOnly: Boolean(rec.hostOnly),
            expiresAt: typeof rec.expiresAt === 'number' ? rec.expiresAt : undefined,
          });
        }
      }
      if (jar.size > 0) state.cookies.set(host, jar);
    }

    if (state.cookies.size > 0) {
      state.authenticated = true;
      state.mode = 'live';
    }
  })();
  return restorePromise;
}

/**
 * Attempt seamless session recovery when an upstream page expires:
 * 1. Follow /maimai-mobile/ redirect chain (portal 302 -> am-all.net)
 * 2. Directly hit SEGA's auth gateway (am-all.net/common_auth/login) so the long-lived `clal` cookie mints a fresh session
 * 3. Only if the user explicitly opted into Android Keystore credential fallback, re-sign in silently via attemptLoginOnServer
 */
async function tryRecoverExpiredSession(epoch: number): Promise<boolean> {
  const def = getActiveServerDef();
  if (def.id === 'demo') return false;

  const progressContext = getAuthProgress()?.context === 'startup' ? 'startup' : 'reconnect';
  const emit = (phase: 'checking' | 'renewing' | 'relogging', message: string) => {
    if (state.authEpoch !== epoch) return;
    setAuthProgress({
      active: true,
      context: progressContext,
      phase,
      message,
      serverName: def.name,
    });
  };

  try {
    // 1. Portal root redirect chain
    emit('checking', 'Verifying live NET session...');
    const renew = await fetchWithJar(`${def.origin}/maimai-mobile/`, {}, 12, epoch);
    if (state.authEpoch !== epoch) return false;
    if (!renew.finalUrl.includes('am-all.net') && !isAuthErrorPage(renew.finalUrl, renew.text)) {
      const homeCheck = await selectFirstAimeIfNeeded(def.origin, renew, epoch);
      if (state.authEpoch !== epoch) return false;
      if (homeCheck.ok && homeCheck.homeHtml) {
        cachePage(`${def.origin}/maimai-mobile/home/`, homeCheck.homeHtml);
        await persistSessionIfRemembered(epoch, true);
        return true;
      }
    }

    // 2. Direct SEGA auth gateway call so `clal` auto-login runs even if /maimai-mobile/ returned a 200 error HTML page
    emit('renewing', 'Renewing auto-login cookie via SEGA gateway...');
    const gwUrl = `${AUTH_ORIGIN}/common_auth/login?site_id=${encodeURIComponent(def.siteId)}&redirect_url=${encodeURIComponent(
      `${def.origin}/maimai-mobile/`
    )}&back_url=${encodeURIComponent(def.backUrl)}`;
    const gwRes = await fetchWithJar(gwUrl, {}, 12, epoch);
    if (state.authEpoch !== epoch) return false;
    if (!gwRes.finalUrl.includes('am-all.net') && !isAuthErrorPage(gwRes.finalUrl, gwRes.text)) {
      const homeCheck = await selectFirstAimeIfNeeded(def.origin, gwRes, epoch);
      if (state.authEpoch !== epoch) return false;
      if (homeCheck.ok && homeCheck.homeHtml) {
        cachePage(`${def.origin}/maimai-mobile/home/`, homeCheck.homeHtml);
        await persistSessionIfRemembered(epoch, true);
        return true;
      }
    }

    // 3. Opt-in encrypted Android Keystore SEGA ID/password fallback (off by default)
    if (state.autoRelogin && state.savedSid && state.savedPassword) {
      emit('relogging', 'Signing in to NET with saved SEGA ID...');
      const relogin = await attemptLoginOnServer(
        def.id,
        state.savedSid,
        state.savedPassword,
        true,
        epoch
      );
      if (state.authEpoch !== epoch) return false;
      if (relogin.ok && relogin.homeHtml) {
        cachePage(`${def.origin}/maimai-mobile/home/`, relogin.homeHtml);
        await persistSessionIfRemembered(epoch, true);
        return true;
      }
    }
  } catch {
    // Recovery failed; caller handles SESSION_EXPIRED
  } finally {
    if (progressContext === 'reconnect') {
      setAuthProgress(null);
    }
  }
  return false;
}

function isIpLiteral(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return true;
  if (h.includes(':')) return true;
  return false;
}

function isDisallowedOrPrivateHost(rawHostname: string): boolean {
  const h = rawHostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase().trim();
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.lan') ||
    h === 'metadata.google.internal'
  ) {
    return true;
  }
  // IPv4 literal checks
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b, c, d] = [Number(v4[1]), Number(v4[2]), Number(v4[3]), Number(v4[4])];
    if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  // Any IPv6 literal (blocks ::, ::1, ::/96, ::ffff:, 64:ff9b:, fc00::/7, fe80::/10, fec0::/10, ff00::/8, etc.)
  if (h.includes(':')) {
    return true;
  }
  return false;
}

function normalizeCustomOrigin(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    if (parsed.port && parsed.port !== '443') return '';
    if (isDisallowedOrPrivateHost(parsed.hostname)) return '';
    return `https://${parsed.hostname.toLowerCase()}`;
  } catch {
    return '';
  }
}

function getServerDefById(serverId: ServerId): ServerDef {
  if (serverId === 'custom' && state.customOrigin) {
    return {
      id: 'custom',
      name: 'Custom Mirror Server',
      region: 'CUSTOM',
      origin: state.customOrigin,
      siteId: 'maimaidxex',
      backUrl: state.customOrigin,
      description: `Custom HTTPS origin (${state.customOrigin})`,
    };
  }
  if (serverId === 'jp') return BUILTIN_SERVERS.jp;
  if (serverId === 'demo') return BUILTIN_SERVERS.demo;
  return BUILTIN_SERVERS.intl;
}

function getActiveServerDef(): ServerDef {
  return getServerDefById(state.serverId);
}

function getServerList(): ServerConfigItem[] {
  const list: ServerConfigItem[] = (['intl', 'jp', 'demo'] as const).map((id) => {
    const def = BUILTIN_SERVERS[id];
    const h = state.healthMap.get(id);
    return {
      id,
      name: def.name,
      region: def.region,
      origin: def.origin,
      siteId: def.siteId,
      description: def.description,
      health: id === 'demo' ? 'local' : h?.health || 'online',
      latencyMs: h?.latencyMs,
      statusNote: h?.statusNote,
    };
  });
  const customClean = normalizeCustomOrigin(state.customOrigin);
  list.push({
    id: 'custom',
    name: 'Custom Mirror / Proxy',
    region: 'CUSTOM',
    origin: customClean || '',
    siteId: 'maimaidxex',
    description: customClean
      ? `Custom HTTPS origin (${customClean})`
      : 'Optional custom HTTPS upstream origin',
    health: state.healthMap.get('custom')?.health || (customClean ? 'online' : 'unreachable'),
    latencyMs: state.healthMap.get('custom')?.latencyMs,
    statusNote: state.healthMap.get('custom')?.statusNote,
  });
  return list;
}

function buildServerState(): ServerState {
  return {
    activeServerId: state.serverId,
    autoSwitch: state.autoSwitch,
    customOrigin: state.customOrigin,
    servers: getServerList(),
    lastSwitchReason: state.lastSwitchReason,
  };
}

function isAllowedRedirectUrl(parsed: URL, extraCustomOrigin?: string): boolean {
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  const h = parsed.hostname.toLowerCase();
  if (isDisallowedOrPrivateHost(h)) return false;
  if (BUILTIN_UPSTREAM_HOSTS.has(h)) return true;
  const activeCustom = extraCustomOrigin || (state.serverId === 'custom' ? state.customOrigin : '');
  if (activeCustom) {
    try {
      const cu = new URL(activeCustom);
      if (cu.origin === parsed.origin) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

function isPublicSuffix(domain: string): boolean {
  const parts = domain.split('.').filter(Boolean);
  if (parts.length <= 1) return true;
  if (parts.length === 2 && PUBLIC_SUFFIX_2L.has(domain)) return true;
  return false;
}

function defaultCookiePath(pathname: string): string {
  if (!pathname || !pathname.startsWith('/')) return '/';
  const idx = pathname.lastIndexOf('/');
  return idx <= 0 ? '/' : pathname.slice(0, idx);
}

function cookieKey(path: string, hostOnly: boolean, name: string): string {
  return `${path}|${hostOnly ? '1' : '0'}|${name}`;
}

function storeSetCookies(requestUrl: string, setCookies: string[], expectedEpoch: number): void {
  if (state.authEpoch !== expectedEpoch) return;
  const reqUrl = new URL(requestUrl);
  const reqHost = reqUrl.hostname.toLowerCase();
  const isHttpsReq = reqUrl.protocol === 'https:';
  const isCustomHost = Boolean(
    state.customOrigin && new URL(state.customOrigin).hostname.toLowerCase() === reqHost
  );

  for (const raw of setCookies) {
    const parts = raw.split(';').map((p) => p.trim());
    const [pair, ...attrs] = parts;
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!SAFE_COOKIE_NAME_RE.test(name) || UNSAFE_HEADER_CHARS_RE.test(value)) continue;

    let domain = reqHost;
    let hostOnly = true;
    let cookiePath = defaultCookiePath(reqUrl.pathname);
    let secure = false;
    let expired = false;
    let expiresAt: number | undefined;
    let hasDomainAttr = false;

    for (const attr of attrs) {
      const lower = attr.toLowerCase();
      if (lower.startsWith('domain=')) {
        hasDomainAttr = true;
        const cand = attr.slice(7).trim().replace(/^\./, '').toLowerCase();
        // Reject Domain= on IP literals or custom origins (force host-only on custom origins)
        if (
          !isIpLiteral(reqHost) &&
          !isCustomHost &&
          cand &&
          !isPublicSuffix(cand) &&
          (reqHost === cand || reqHost.endsWith(`.${cand}`))
        ) {
          domain = cand;
          hostOnly = false;
        } else {
          domain = '';
        }
      } else if (lower.startsWith('path=')) {
        const p = attr.slice(5).trim();
        if (p.startsWith('/')) cookiePath = p;
      } else if (lower === 'secure') {
        secure = true;
      } else if (lower.startsWith('max-age=')) {
        const sec = Number.parseInt(attr.slice(8).trim(), 10);
        if (!Number.isNaN(sec)) {
          if (sec <= 0) expired = true;
          else expiresAt = Date.now() + sec * 1000;
        }
      } else if (lower.startsWith('expires=')) {
        const dt = Date.parse(attr.slice(8).trim());
        if (!Number.isNaN(dt)) {
          if (dt <= Date.now()) expired = true;
          else if (expiresAt === undefined) expiresAt = dt;
        }
      }
    }

    // RFC 6265bis cookie prefix checks
    if (name.startsWith('__Secure-') && (!secure || !isHttpsReq)) continue;
    if (name.startsWith('__Host-') && (!secure || !isHttpsReq || hasDomainAttr || cookiePath !== '/')) {
      continue;
    }

    if (!domain) continue;
    if (!state.cookies.has(domain)) {
      if (state.cookies.size >= MAX_COOKIE_DOMAINS) continue;
      state.cookies.set(domain, new Map());
    }
    // Ensure SEGA's long-lived `clal` auto-login cookie stays readable across /common_auth/* on am-all.net
    if (name.toLowerCase() === 'clal' && domain === 'lng-tgk-aime-gw.am-all.net') {
      cookiePath = '/';
    }

    const jar = state.cookies.get(domain)!;
    const key = cookieKey(cookiePath, hostOnly, name);
    if (expired || value === '' || value.toLowerCase() === 'deleted') {
      if (jar.delete(key)) state.cookiesDirty = true;
    } else {
      if (!jar.has(key) && jar.size >= MAX_COOKIES_PER_DOMAIN) continue;
      const prev = jar.get(key);
      if (!prev || prev.value !== value || prev.expiresAt !== expiresAt) {
        state.cookiesDirty = true;
      }
      jar.set(key, { name, value, secure, path: cookiePath, hostOnly, expiresAt });
    }
  }
}

function getCookieHeader(targetUrl: string): string {
  const parsed = new URL(targetUrl);
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '/';
  const isHttps = parsed.protocol === 'https:';
  const now = Date.now();
  const matches: Array<{ name: string; value: string; exact: boolean; pathLen: number }> = [];

  for (const [domain, jar] of state.cookies.entries()) {
    const exact = host === domain;
    const sub = !isIpLiteral(host) && host.endsWith(`.${domain}`);
    if (!exact && !sub) continue;

    for (const [key, rec] of jar.entries()) {
      if (rec.expiresAt !== undefined && rec.expiresAt <= now) {
        jar.delete(key);
        continue;
      }
      if (rec.hostOnly && !exact) continue;
      if (rec.secure && !isHttps) continue;
      const pathOk =
        pathname === rec.path ||
        (pathname.startsWith(rec.path) &&
          (rec.path.endsWith('/') || pathname[rec.path.length] === '/'));
      if (!pathOk) continue;
      matches.push({ name: rec.name, value: rec.value, exact, pathLen: rec.path.length });
    }
  }

  // RFC 6265 §5.4: more specific path & exact-host cookies take precedence
  matches.sort((a, b) => {
    if (b.pathLen !== a.pathLen) return b.pathLen - a.pathLen;
    return Number(b.exact) - Number(a.exact);
  });

  const emitted = new Set<string>();
  const pairs: string[] = [];
  for (const m of matches) {
    if (emitted.has(m.name)) continue;
    emitted.add(m.name);
    pairs.push(`${m.name}=${m.value}`);
  }
  return pairs.join('; ');
}

function resolveSameOriginMaimaiUrl(origin: string, rawPath: string, requiredPrefix = '/maimai-mobile/'): string {
  const originUrl = new URL(origin);
  const resolved = new URL(rawPath, originUrl);
  if (resolved.origin !== originUrl.origin) {
    throw new Error('FORBIDDEN_CROSS_ORIGIN_TARGET');
  }
  if (!resolved.pathname.startsWith(requiredPrefix)) {
    throw new Error('FORBIDDEN_PATH');
  }
  return resolved.toString();
}

function enqueueTask<T>(fn: (epoch: number) => Promise<T>): Promise<T> {
  const epoch = state.authEpoch;
  const run = state.queue.then(async () => {
    if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
    const elapsed = Date.now() - state.lastRequestAt;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await new Promise((r) => setTimeout(r, MIN_REQUEST_INTERVAL_MS - elapsed));
    }
    if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
    state.lastRequestAt = Date.now();
    return fn(epoch);
  });
  state.queue = run.catch(() => {});
  return run;
}

async function fetchWithJar(
  url: string,
  opts: {
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
  } = {},
  maxRedirects = 12,
  expectedEpoch = state.authEpoch
): Promise<{ finalUrl: string; status: number; text: string }> {
  let currentUrl = url;
  let method: 'GET' | 'POST' = opts.method || 'GET';
  let body = opts.body;
  let headers: Record<string, string> = { ...(opts.headers || {}) };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (state.authEpoch !== expectedEpoch) throw new Error('SESSION_REVOKED');
    const curParsed = new URL(currentUrl);
    if (!isAllowedRedirectUrl(curParsed)) {
      throw new Error(`Blocked request to untrusted host: ${curParsed.hostname}`);
    }

    const cookieHeader = getCookieHeader(currentUrl);
    const reqHeaders: Record<string, string> = {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,ja;q=0.8',
      ...headers,
    };
    if (cookieHeader) reqHeaders.Cookie = cookieHeader;

    const res = await nativeHttpRequest({
      url: currentUrl,
      method,
      headers: reqHeaders,
      data: body,
      disableRedirects: true,
      responseType: 'text',
      timeoutMs: 15000,
    });

    storeSetCookies(currentUrl, res.setCookies, expectedEpoch);

    const loc = res.headers['location'];
    if (loc && [301, 302, 303, 307, 308].includes(res.status)) {
      const nextUrl = new URL(loc, currentUrl);
      if (!isAllowedRedirectUrl(nextUrl)) {
        throw new Error(`Blocked redirect to untrusted host: ${nextUrl.hostname}`);
      }
      const crossOrigin = nextUrl.origin !== curParsed.origin;
      if (res.status === 301 || res.status === 302 || res.status === 303 || crossOrigin) {
        method = 'GET';
        body = undefined;
        delete headers['Content-Type'];
        delete headers['content-type'];
      }
      if (crossOrigin) {
        delete headers['Origin'];
        delete headers['origin'];
        delete headers['Referer'];
        delete headers['referer'];
      }
      currentUrl = nextUrl.toString();
      continue;
    }

    return { finalUrl: currentUrl, status: res.status, text: res.data };
  }

  throw new Error('Too many redirects while contacting the upstream NET server.');
}

function isAuthErrorPage(finalUrl: string, html: string): boolean {
  const lowerUrl = finalUrl.toLowerCase();
  if (lowerUrl.includes('/maimai-mobile/error/') || lowerUrl.includes('am-all.net/web/login')) {
    return true;
  }
  const lower = html.toLowerCase();
  return (
    lower.includes('please log in again') ||
    lower.includes('error code : 200002') ||
    lower.includes('error code : 100001') ||
    lower.includes('もう一度ログイン')
  );
}

function isGenericErrorPage(finalUrl: string, html: string): boolean {
  const lowerUrl = finalUrl.toLowerCase();
  if (lowerUrl.includes('/maimai-mobile/error/')) return true;
  return /ERROR CODE\s*:\s*\d+/i.test(html);
}

function cachePage(key: string, html: string): void {
  if (html.length > MAX_PAGE_CACHE_ENTRY_CHARS) return;
  if (state.pageCache.size >= MAX_PAGE_CACHE) {
    const firstKey = state.pageCache.keys().next().value;
    if (firstKey) state.pageCache.delete(firstKey);
  }
  state.pageCache.set(key, { html, fetchedAt: Date.now() });
}

function invalidateCache(prefix?: string): void {
  if (!prefix) {
    state.pageCache.clear();
    return;
  }
  for (const key of Array.from(state.pageCache.keys())) {
    if (key.includes(prefix)) state.pageCache.delete(key);
  }
}

async function selectFirstAimeIfNeeded(
  origin: string,
  res: { finalUrl: string; text: string },
  epoch: number
): Promise<{ ok: boolean; error?: string; homeHtml?: string }> {
  let homeRes = res;
  if (res.finalUrl.includes('/aimeList/') || res.text.includes('aimeList/submit')) {
    const $ = cheerio.load(res.text);
    const submitIdx =
      $('form[action*="aimeList/submit"] input[name="idx"], button[name="idx"]')
        .first()
        .attr('value') || '0';
    homeRes = await fetchWithJar(
      `${origin}/maimai-mobile/aimeList/submit/?idx=${encodeURIComponent(submitIdx)}`,
      { headers: { Referer: res.finalUrl } },
      12,
      epoch
    );
  }
  if (!homeRes.finalUrl.includes('/maimai-mobile/home/')) {
    homeRes = await fetchWithJar(
      `${origin}/maimai-mobile/home/`,
      { headers: { Referer: `${origin}/maimai-mobile/` } },
      12,
      epoch
    );
  }
  if (isAuthErrorPage(homeRes.finalUrl, homeRes.text) || isGenericErrorPage(homeRes.finalUrl, homeRes.text)) {
    return {
      ok: false,
      error: 'Signed into SEGA ID, but no active player profile was returned on this server.',
    };
  }
  return { ok: true, homeHtml: homeRes.text };
}

async function attemptLoginOnServer(
  serverId: Exclude<ServerId, 'demo'>,
  sid: string,
  password: string,
  retention: boolean,
  epoch: number
): Promise<{ ok: boolean; error?: string; homeHtml?: string }> {
  const def = getServerDefById(serverId);
  const origin = def.origin;

  try {
    const entry = await fetchWithJar(
      `${AUTH_ORIGIN}/common_auth/login?site_id=${encodeURIComponent(def.siteId)}&redirect_url=${encodeURIComponent(
        `${origin}/maimai-mobile/`
      )}&back_url=${encodeURIComponent(def.backUrl)}`,
      {},
      12,
      epoch
    );
    if (state.authEpoch !== epoch) return { ok: false, error: 'Session revoked.' };

    const $ = cheerio.load(entry.text);
    const $form = $('form[action*="login"]').first().length ? $('form[action*="login"]').first() : $('form').first();
    const action = $form.attr('action') || '/common_auth/login/sid/';
    const postUrl = new URL(action, entry.finalUrl);
    if (postUrl.origin !== AUTH_ORIGIN && !(serverId === 'custom' && postUrl.origin === origin)) {
      return { ok: false, error: 'Unexpected authentication form target.' };
    }

    const params = new URLSearchParams();
    $form.find('input[type="hidden"]').each((_, inp) => {
      const name = $(inp).attr('name');
      const val = $(inp).attr('value') ?? '';
      if (name) params.set(name, val);
    });
    params.set('sid', sid);
    params.set('password', password);
    if (retention) params.set('retention', '1');

    const loginRes = await fetchWithJar(
      postUrl.toString(),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: entry.finalUrl,
          Origin: postUrl.origin,
        },
        body: params.toString(),
      },
      12,
      epoch
    );
    if (state.authEpoch !== epoch) return { ok: false, error: 'Session revoked.' };

    if (loginRes.finalUrl.includes('am-all.net') && /error|incorrect|invalid|誤り/i.test(loginRes.text)) {
      return { ok: false, error: 'Invalid SEGA ID or password.' };
    }

    const homeCheck = await selectFirstAimeIfNeeded(origin, loginRes, epoch);
    if (state.authEpoch !== epoch) return { ok: false, error: 'Session revoked.' };
    return homeCheck;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach authentication gateway.',
    };
  }
}

async function loginWithSegaIdOnDevice(
  sid: string,
  password: string,
  retention: boolean,
  requestedServer?: ServerId,
  autoSwitch?: boolean,
  autoRelogin = false
) {
  return enqueueTask(async (epoch) => {
    if (typeof autoSwitch === 'boolean') state.autoSwitch = autoSwitch;
    const startServer: Exclude<ServerId, 'demo'> =
      requestedServer && requestedServer !== 'demo'
        ? requestedServer
        : state.serverId === 'demo'
          ? 'intl'
          : state.serverId;

    const candidates: Array<Exclude<ServerId, 'demo'>> = [startServer];
    if (state.autoSwitch && startServer !== 'custom') {
      const alt: Exclude<ServerId, 'demo'> = startServer === 'intl' ? 'jp' : 'intl';
      if (!candidates.includes(alt)) candidates.push(alt);
    }

    let lastErr = 'Unable to sign in.';
    for (const srv of candidates) {
      if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      state.cookies.clear();
      const attempt = await attemptLoginOnServer(srv, sid, password, retention, epoch);
      if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      if (attempt.ok && attempt.homeHtml) {
        const switchedServer = srv !== startServer;
        state.serverId = srv;
        state.authenticated = true;
        state.mode = 'live';
        state.retention = retention;
        state.autoRelogin = Boolean(retention && autoRelogin);
        state.savedSid = state.autoRelogin ? sid : undefined;
        state.savedPassword = state.autoRelogin ? password : undefined;
        state.authKind = 'sega';
        state.connectedAt = new Date().toISOString();
        state.lastError = undefined;
        invalidateCache();
        cachePage(`${getActiveServerDef().origin}/maimai-mobile/home/`, attempt.homeHtml);
        try {
          const prof = parseHomeAndPlayerData(attempt.homeHtml);
          state.playerName = prof.name;
        } catch {
          // ignore
        }
        if (retention) {
          await persistSessionIfRemembered(epoch, true);
        } else {
          await clearPersistedAuth();
        }
        return {
          ok: true,
          mode: 'live' as const,
          serverId: srv,
          switchedServer,
          playerName: state.playerName,
          connectedAt: state.connectedAt,
        };
      }
      lastErr = attempt.error || lastErr;
    }
    return { ok: false, error: lastErr };
  });
}

async function connectWithCookiesOnDevice(
  cookieString: string,
  requestedServer?: ServerId,
  autoSwitch?: boolean,
  retention = true
) {
  return enqueueTask(async (epoch) => {
    if (typeof autoSwitch === 'boolean') state.autoSwitch = autoSwitch;
    const startServer: Exclude<ServerId, 'demo'> =
      requestedServer && requestedServer !== 'demo'
        ? requestedServer
        : state.serverId === 'demo'
          ? 'intl'
          : state.serverId;

    const candidates: Array<Exclude<ServerId, 'demo'>> = [startServer];
    if (state.autoSwitch && startServer !== 'custom') {
      const alt: Exclude<ServerId, 'demo'> = startServer === 'intl' ? 'jp' : 'intl';
      if (!candidates.includes(alt)) candidates.push(alt);
    }

    const pairs = cookieString
      .slice(0, 16384)
      .replace(/^Cookie:\s*/i, '')
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.includes('='));

    if (pairs.length === 0) {
      return { ok: false, error: 'Please paste a valid Cookie string from the official NET portal.' };
    }

    for (const srv of candidates) {
      if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      const def = getServerDefById(srv);
      const host = new URL(def.origin).hostname.toLowerCase();
      state.cookies.clear();
      const jar = new Map<string, CookieRecord>();
      for (const pair of pairs) {
        if (jar.size >= MAX_COOKIES_PER_DOMAIN) break;
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (name && value && SAFE_COOKIE_NAME_RE.test(name) && !UNSAFE_HEADER_CHARS_RE.test(value)) {
          jar.set(cookieKey('/', true, name), { name, value, secure: true, path: '/', hostOnly: true });
        }
      }
      state.cookies.set(host, jar);

      try {
        const res = await fetchWithJar(`${def.origin}/maimai-mobile/home/`, {}, 12, epoch);
        if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
        if (!isAuthErrorPage(res.finalUrl, res.text) && !isGenericErrorPage(res.finalUrl, res.text)) {
          const switchedServer = srv !== startServer;
          state.serverId = srv;
          state.authenticated = true;
          state.mode = 'live';
          state.retention = retention;
          state.authKind = 'cookie';
          state.connectedAt = new Date().toISOString();
          state.lastError = undefined;
          invalidateCache();
          cachePage(`${def.origin}/maimai-mobile/home/`, res.text);
          try {
            const prof = parseHomeAndPlayerData(res.text);
            state.playerName = prof.name;
          } catch {
            // ignore
          }
          if (retention) {
            await persistSessionIfRemembered(epoch, true);
          } else {
            await clearPersistedAuth();
          }
          return {
            ok: true,
            mode: 'live' as const,
            serverId: srv,
            switchedServer,
            playerName: state.playerName,
            connectedAt: state.connectedAt,
          };
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'SESSION_REVOKED') throw err;
        // try next candidate
      }
    }

    state.cookies.clear();
    return {
      ok: false,
      error:
        'Those session cookies were rejected or expired. Copy the full Cookie header (including `_t`, `userId`, and `clal`) while signed into the official NET portal.',
    };
  });
}

async function fetchMaimaiPage(
  pagePath: string,
  opts?: { optional?: boolean; bypassCache?: boolean }
): Promise<string> {
  return enqueueTask(async (epoch) => {
    if (!state.authenticated || state.mode !== 'live' || state.authEpoch !== epoch) {
      throw new Error('NOT_AUTHENTICATED');
    }
    const def = getActiveServerDef();
    const url = resolveSameOriginMaimaiUrl(def.origin, pagePath);
    if (!opts?.bypassCache) {
      const cached = state.pageCache.get(url);
      if (cached && Date.now() - cached.fetchedAt < PAGE_CACHE_TTL_MS) {
        return cached.html;
      }
    }
    let res = await fetchWithJar(
      url,
      { headers: { Referer: `${def.origin}/maimai-mobile/home/` } },
      12,
      epoch
    );
    if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
    if (isAuthErrorPage(res.finalUrl, res.text)) {
      const recovered = await tryRecoverExpiredSession(epoch);
      if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      if (recovered) {
        const activeDef = getActiveServerDef();
        const retryUrl = resolveSameOriginMaimaiUrl(activeDef.origin, pagePath);
        res = await fetchWithJar(
          retryUrl,
          { headers: { Referer: `${activeDef.origin}/maimai-mobile/home/` } },
          12,
          epoch
        );
        if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      }
    }
    if (isAuthErrorPage(res.finalUrl, res.text)) {
      if (!opts?.optional) {
        state.authenticated = false;
        state.mode = 'demo';
      }
      throw new Error('SESSION_EXPIRED');
    }
    if (isGenericErrorPage(res.finalUrl, res.text)) {
      if (opts?.optional) throw new Error('PAGE_UNAVAILABLE');
      throw new Error('Upstream page error.');
    }
    cachePage(url, res.text);
    void persistSessionIfRemembered(epoch);
    return res.text;
  });
}

async function fetchFirstAvailable(paths: string[]): Promise<{ path: string; html: string } | null> {
  for (const p of paths) {
    try {
      const html = await fetchMaimaiPage(p, { optional: true });
      return { path: p, html };
    } catch (e) {
      if (e instanceof Error && (e.message === 'SESSION_EXPIRED' || e.message === 'SESSION_REVOKED')) throw e;
    }
  }
  return null;
}

async function postMaimaiForm(
  targetPath: string,
  fields: Record<string, string>,
  refererPath = '/maimai-mobile/home/',
  requiredActionPrefix = '/maimai-mobile/'
): Promise<{ finalUrl: string; text: string }> {
  return enqueueTask(async (epoch) => {
    if (!state.authenticated || state.mode !== 'live' || state.authEpoch !== epoch) {
      throw new Error('NOT_AUTHENTICATED');
    }
    const def = getActiveServerDef();
    const url = resolveSameOriginMaimaiUrl(def.origin, targetPath, requiredActionPrefix);
    const referer = resolveSameOriginMaimaiUrl(def.origin, refererPath);
    const body = new URLSearchParams(fields).toString();
    let res = await fetchWithJar(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: referer,
          Origin: def.origin,
        },
        body,
      },
      12,
      epoch
    );
    if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
    if (isAuthErrorPage(res.finalUrl, res.text)) {
      const recovered = await tryRecoverExpiredSession(epoch);
      if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      if (recovered) {
        const activeDef = getActiveServerDef();
        res = await fetchWithJar(
          resolveSameOriginMaimaiUrl(activeDef.origin, targetPath, requiredActionPrefix),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: resolveSameOriginMaimaiUrl(activeDef.origin, refererPath),
              Origin: activeDef.origin,
            },
            body,
          },
          12,
          epoch
        );
        if (state.authEpoch !== epoch) throw new Error('SESSION_REVOKED');
      }
    }
    if (isAuthErrorPage(res.finalUrl, res.text)) {
      state.authenticated = false;
      state.mode = 'demo';
      throw new Error('SESSION_EXPIRED');
    }
    if (isGenericErrorPage(res.finalUrl, res.text)) {
      throw new Error('Action rejected by the upstream NET server (page error).');
    }
    void persistSessionIfRemembered(epoch);
    return { finalUrl: res.finalUrl, text: res.text };
  });
}

function isAllowedImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (isDisallowedOrPrivateHost(host)) return false;
    if (ALLOWED_IMAGE_CDN_HOSTS.has(host)) return true;
    if (state.serverId === 'custom' && state.customOrigin) {
      if (new URL(state.customOrigin).origin === parsed.origin) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Fetch an image natively via CapacitorHttp (with session cookies ONLY for the active portal origin)
 * and return a canvas/download-safe data:image/...;base64,... URL.
 */
export async function fetchOnDeviceImageAsDataUrl(
  rawUrl: string,
  expectedEpoch?: number
): Promise<string | null> {
  let target = rawUrl;
  if (target.startsWith('/api/asset?')) {
    const qs = new URLSearchParams(target.split('?')[1] || '');
    target = qs.get('url') || '';
  }
  if (!target) return null;
  if (target.startsWith('data:')) {
    return RASTER_DATA_URI_RE.test(target) ? target : null;
  }
  if (!isAllowedImageUrl(target)) return null;

  const cached = state.imageCache.get(target);
  if (cached) return cached;

  const parsed = new URL(target);
  const def = getActiveServerDef();
  const isActivePortalOrigin = def.id !== 'demo' && parsed.origin === def.origin;
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT };
  if (isActivePortalOrigin) {
    headers.Referer = `${def.origin}/maimai-mobile/home/`;
    if (state.authenticated && state.mode === 'live') {
      const ck = getCookieHeader(target);
      if (ck) headers.Cookie = ck;
    }
  }

  const dataUrl = await nativeFetchImageAsDataUrl(target, headers, isAllowedImageUrl);
  if (dataUrl && (expectedEpoch === undefined || state.authEpoch === expectedEpoch)) {
    if (state.imageCache.size >= MAX_IMAGE_CACHE) {
      const firstKey = state.imageCache.keys().next().value;
      if (firstKey) state.imageCache.delete(firstKey);
    }
    state.imageCache.set(target, dataUrl);
  }
  return dataUrl;
}

/**
 * Unwrap `/api/asset?url=...` into allowlisted direct HTTPS URLs for fast <img> rendering on Android.
 */
function unwrapAssetUrlsDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('/api/asset?')) {
      const qs = new URLSearchParams(value.split('?')[1] || '');
      const unwrapped = qs.get('url') || '';
      return (isAllowedImageUrl(unwrapped) ? unwrapped : '') as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => unwrapAssetUrlsDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = unwrapAssetUrlsDeep(v);
    }
    return out as T;
  }
  return value;
}

async function probeServersOnDevice() {
  for (const id of ['intl', 'jp'] as const) {
    const def = BUILTIN_SERVERS[id];
    const start = Date.now();
    try {
      const res = await nativeHttpRequest({
        url: `${def.origin}/maimai-mobile/`,
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT },
        disableRedirects: true,
        responseType: 'text',
        timeoutMs: 8000,
      });
      const latencyMs = Date.now() - start;
      const isMaint = /maintenance|メンテナンス/i.test(res.data || '');
      state.healthMap.set(id, {
        health: isMaint ? 'maintenance' : res.status < 500 ? 'online' : 'unreachable',
        latencyMs,
        statusNote: isMaint ? 'Maintenance detected' : `HTTP ${res.status}`,
      });
    } catch {
      state.healthMap.set(id, { health: 'unreachable', statusNote: 'Timeout or unreachable' });
    }
  }
}

/**
 * Main on-device router handling every `/api/*` request locally inside the Android APK.
 */
export async function handleOnDeviceApi<T>(rawUrl: string, init?: RequestInit): Promise<T> {
  await ensureSessionRestored();
  const method = (init?.method || 'GET').toUpperCase();
  const body =
    typeof init?.body === 'string' && init.body.trim()
      ? (JSON.parse(init.body) as Record<string, any>)
      : {};
  const parsedUrl = new URL(rawUrl, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const qp = parsedUrl.searchParams;
  const def = getActiveServerDef();
  const baseOrigin = def.id === 'demo' ? 'https://maimaidx-eng.com' : def.origin;

  // Health & catalog
  if (pathname === '/api/health') {
    await ensureCatalogLoaded();
    return {
      ok: true,
      service: 'maiterial-net-on-device',
      catalog: getCatalogMeta(),
      routeCount: MAIMAI_ROUTES.length,
      timestamp: new Date().toISOString(),
    } as unknown as T;
  }

  if (pathname === '/api/catalog/meta') {
    await ensureCatalogLoaded();
    return getCatalogMeta() as unknown as T;
  }

  if (pathname === '/api/cache/clear' && method === 'POST') {
    invalidateCache();
    return { ok: true } as unknown as T;
  }

  if (pathname === '/api/routes') {
    return {
      serverId: state.serverId,
      origin: baseOrigin,
      discoveredPaths: Array.from(state.discoveredPaths),
      routes: MAIMAI_ROUTES.map((r) => ({ ...r, upstreamUrl: `${baseOrigin}${r.path}` })),
    } as unknown as T;
  }

  // Servers
  if (pathname === '/api/servers') {
    return buildServerState() as unknown as T;
  }

  if (pathname === '/api/servers/probe' && method === 'POST') {
    if (typeof body.customOrigin === 'string') {
      state.customOrigin = normalizeCustomOrigin(body.customOrigin);
    }
    await probeServersOnDevice();
    return buildServerState() as unknown as T;
  }

  if (pathname === '/api/servers/select' && method === 'POST') {
    const validIds: ServerId[] = ['intl', 'jp', 'custom', 'demo'];
    const nextId: ServerId = validIds.includes(body.serverId) ? body.serverId : state.serverId;
    const nextCustomOrigin =
      nextId !== 'custom'
        ? ''
        : typeof body.customOrigin === 'string'
          ? normalizeCustomOrigin(body.customOrigin)
          : state.customOrigin;
    if (typeof body.autoSwitch === 'boolean') state.autoSwitch = body.autoSwitch;
    if (nextId !== state.serverId || nextCustomOrigin !== state.customOrigin) {
      await teardownLiveSession();
    }
    state.customOrigin = nextCustomOrigin;
    state.serverId = nextId;
    state.lastSwitchReason = `Selected ${getActiveServerDef().name}`;
    return { ok: true, ...buildServerState() } as unknown as T;
  }

  if (pathname === '/api/servers/auto-select' && method === 'POST') {
    await probeServersOnDevice();
    const intlH = state.healthMap.get('intl');
    const jpH = state.healthMap.get('jp');
    const pick: ServerId =
      intlH?.health === 'online' &&
      (jpH?.health !== 'online' || (intlH.latencyMs ?? 9999) <= (jpH.latencyMs ?? 9999))
        ? 'intl'
        : jpH?.health === 'online'
          ? 'jp'
          : 'intl';
    if (pick !== state.serverId) {
      await teardownLiveSession();
    }
    state.serverId = pick;
    state.autoSwitch = true;
    state.lastSwitchReason = `Auto-selected ${pick.toUpperCase()} server.`;
    return { ok: true, selectedServerId: pick, reason: state.lastSwitchReason, ...buildServerState() } as unknown as T;
  }

  // Auth
  if (pathname === '/api/auth/status') {
    return {
      authenticated: state.authenticated,
      mode: state.mode,
      serverId: state.serverId,
      serverOrigin: def.origin,
      autoSwitch: state.autoSwitch,
      playerName: state.playerName || (state.mode === 'demo' ? 'SKY☆RUNNER' : undefined),
      connectedAt: state.connectedAt,
      lastError: state.lastError,
    } as unknown as T;
  }

  if (pathname === '/api/auth/keepalive' && method === 'POST') {
    if (!state.authenticated || state.mode !== 'live') {
      return { ok: false, active: false } as unknown as T;
    }
    try {
      await fetchMaimaiPage('/maimai-mobile/home/', { optional: true, bypassCache: true });
      return { ok: true, active: true } as unknown as T;
    } catch (err) {
      const expired = err instanceof Error && err.message === 'SESSION_EXPIRED';
      return { ok: false, active: !expired, expired } as unknown as T;
    }
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const res = await loginWithSegaIdOnDevice(
      String(body.sid || ''),
      String(body.password || ''),
      Boolean(body.retention ?? true),
      body.serverId,
      body.autoSwitch,
      Boolean(body.autoRelogin ?? false)
    );
    if (!res.ok) throw new Error(res.error || 'Unable to sign in.');
    return res as unknown as T;
  }

  if (pathname === '/api/auth/cookie' && method === 'POST') {
    const res = await connectWithCookiesOnDevice(
      String(body.cookieString || ''),
      body.serverId,
      body.autoSwitch,
      Boolean(body.retention ?? true)
    );
    if (!res.ok) throw new Error(res.error || 'Unable to verify session cookies.');
    return res as unknown as T;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    await teardownLiveSession();
    return { ok: true, mode: 'demo' } as unknown as T;
  }

  // Profile
  if (pathname === '/api/profile') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      const p = buildDemoProfile();
      return unwrapAssetUrlsDeep(
        state.demoPlayerNameOverride ? { ...p, name: state.demoPlayerNameOverride } : p
      ) as unknown as T;
    }
    const profileEpoch = state.authEpoch;
    const homeHtml = await fetchMaimaiPage('/maimai-mobile/home/');
    const playerHtml = await fetchMaimaiPage('/maimai-mobile/playerData/', { optional: true }).catch(() => undefined);
    const friendCodeHtml = await fetchMaimaiPage('/maimai-mobile/friend/userFriendCode/', { optional: true }).catch(() => undefined);
    if (state.authEpoch !== profileEpoch) throw new Error('SESSION_REVOKED');
    const profile = parseHomeAndPlayerData(homeHtml, playerHtml, friendCodeHtml);
    const regionKey: 'intl' | 'jp' = state.serverId === 'jp' ? 'jp' : 'intl';
    const chartTotals = getCatalogChartTotals(regionKey);
    profile.clearSummary.chartTotals = chartTotals;
    if (!profile.clearSummary.totalCharts || profile.clearSummary.totalCharts <= 0) {
      profile.clearSummary.totalCharts = chartTotals.All;
    }
    if (state.authenticated && state.authEpoch === profileEpoch) state.playerName = profile.name;
    if (profile.iconUrl) {
      const dataUrl = await fetchOnDeviceImageAsDataUrl(profile.iconUrl, profileEpoch);
      if (dataUrl) profile.iconUrl = dataUrl;
    }
    return unwrapAssetUrlsDeep(profile) as unknown as T;
  }

  // Rating (B50)
  if (pathname === '/api/rating') {
    await ensureCatalogLoaded();
    const regionKey: 'intl' | 'jp' = state.serverId === 'jp' ? 'jp' : 'intl';
    const newVersionLabel = getActiveNewVersionLabel(regionKey);
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep({
        ...buildDemoRatingBreakdown(),
        newVersionLabel,
      }) as unknown as T;
    }
    try {
      const html = await fetchMaimaiPage('/maimai-mobile/home/ratingTargetMusic/', { optional: true });
      const parsed = parseRatingTargetMusic(html);

      // Fetch ONLY the unique difficulty library pages present in the B50 (cached 5 min) so FC/AP/Sync/DX Stars populate accurately!
      const allParsed = [
        ...parsed.newSongs,
        ...parsed.oldSongs,
        ...(parsed.newCandidates || []),
        ...(parsed.oldCandidates || []),
      ];
      const neededDiffs = Array.from(new Set(allParsed.map((s) => s.diffIndex)));
      const libraryScores: ReturnType<typeof parseMusicList> = [];
      for (const d of neededDiffs) {
        try {
          const diffHtml = await fetchMaimaiPage(
            `/maimai-mobile/record/musicGenre/search/?genre=99&diff=${d}`,
            { optional: true }
          );
          libraryScores.push(...parseMusicList(diffHtml, d));
        } catch {
          // Non-fatal
        }
      }

      const newSongs = mergeScoreBadgesFromLibrary(parsed.newSongs, libraryScores).map(enrichSongScore);
      const oldSongs = mergeScoreBadgesFromLibrary(parsed.oldSongs, libraryScores).map(enrichSongScore);
      const newCandidates = mergeScoreBadgesFromLibrary(
        parsed.newCandidates || [],
        libraryScores
      ).map(enrichSongScore);
      const oldCandidates = mergeScoreBadgesFromLibrary(
        parsed.oldCandidates || [],
        libraryScores
      ).map(enrichSongScore);
      const newTotal = newSongs.reduce((a, s) => a + s.rating, 0);
      const oldTotal = oldSongs.reduce((a, s) => a + s.rating, 0);
      return unwrapAssetUrlsDeep({
        ...parsed,
        totalRating: newTotal + oldTotal,
        newTotal,
        oldTotal,
        newAvg: newSongs.length ? Math.round(newTotal / newSongs.length) : 0,
        oldAvg: oldSongs.length ? Math.round(oldTotal / oldSongs.length) : 0,
        newFloor: newSongs.length ? Math.min(...newSongs.map((s) => s.rating)) : 0,
        oldFloor: oldSongs.length ? Math.min(...oldSongs.map((s) => s.rating)) : 0,
        newSongs,
        oldSongs,
        newCandidates,
        oldCandidates,
        newVersionLabel,
      }) as unknown as T;
    } catch (e) {
      if (e instanceof Error && e.message === 'PAGE_UNAVAILABLE') {
        return {
          totalRating: 0,
          newTotal: 0,
          oldTotal: 0,
          newAvg: 0,
          oldAvg: 0,
          newFloor: 0,
          oldFloor: 0,
          newSongs: [],
          oldSongs: [],
          newVersionLabel,
          source: 'live',
        } as unknown as T;
      }
      throw e;
    }
  }

  // Songs
  if (pathname === '/api/songs') {
    await ensureCatalogLoaded();
    const diffParam = (qp.get('diff') || 'all').trim();
    const parsedDiff = diffParam !== 'all' ? Number.parseInt(diffParam, 10) : NaN;
    const hasValidDiff = /^(?:[0-4]|10)$/.test(diffParam) && Number.isInteger(parsedDiff);

    if (state.mode !== 'live' || !state.authenticated) {
      const all = buildDemoAllSongs();
      return unwrapAssetUrlsDeep({
        source: 'demo',
        songs: hasValidDiff
          ? parsedDiff === 10
            ? all.filter((s) => s.chartType === 'UTAGE')
            : all.filter((s) => s.chartType !== 'UTAGE' && s.diffIndex === parsedDiff)
          : all,
      }) as unknown as T;
    }

    const diffs: Array<DifficultyIndex | 10> = hasValidDiff
      ? [parsedDiff as DifficultyIndex | 10]
      : [2, 3, 4, 10];
    const collected = [];
    for (const d of diffs) {
      try {
        const html = await fetchMaimaiPage(`/maimai-mobile/record/musicGenre/search/?genre=99&diff=${d}`, {
          optional: true,
        });
        collected.push(...parseMusicList(html, d).map(enrichSongScore));
      } catch (e) {
        if (e instanceof Error && e.message === 'SESSION_EXPIRED') throw e;
      }
    }
    return unwrapAssetUrlsDeep({ source: 'live', songs: collected }) as unknown as T;
  }

  // Individual song detail (per-difficulty play counts + favorite form)
  if (pathname === '/api/songs/detail') {
    await ensureCatalogLoaded();
    const idx = (qp.get('idx') || '').trim();
    const titleHint = (qp.get('title') || '').trim();
    if (!idx || /[\r\n\s]/.test(idx)) {
      throw new Error('Invalid song idx');
    }
    if (state.mode !== 'live' || !state.authenticated) {
      const favTitles = new Set<string>();
      for (const s of buildDemoAllSongs().slice(0, 6)) {
        if (!state.demoRemovedFavorites.has(`fav-${s.id}`) && !state.demoRemovedFavorites.has(s.title.toLowerCase())) {
          favTitles.add(s.title.toLowerCase());
        }
      }
      for (const f of state.demoAddedFavorites.values()) {
        favTitles.add(f.title.toLowerCase());
      }
      return unwrapAssetUrlsDeep(buildDemoSongDetail(idx, favTitles, titleHint)) as unknown as T;
    }
    try {
      const html = await fetchMaimaiPage(
        `/maimai-mobile/record/musicDetail/?idx=${encodeURIComponent(idx)}`,
        { optional: true }
      );
      return unwrapAssetUrlsDeep(parseMusicDetail(html, idx)) as unknown as T;
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') throw err;
      return {
        source: 'live',
        idx,
        playCountsByDifficulty: {},
        totalPlayCount: 0,
        isFavorite: false,
        canToggleFavorite: false,
      } as unknown as T;
    }
  }

  if (pathname === '/api/songs/favorite' && method === 'POST') {
    const title = String(body.title || '').trim();
    const artist = String(body.artist || '').trim() || undefined;
    const genre = String(body.genre || 'maimai').trim() || 'maimai';
    const currentlyFavorite = Boolean(body.isFavorite);
    const rawAction = String(body.favoriteAction || '').trim();
    const rawFields = body.favoriteFields;

    if (state.mode !== 'live' || !state.authenticated) {
      const key = title.toLowerCase();
      if (currentlyFavorite) {
        state.demoAddedFavorites.delete(key);
        if (key) state.demoRemovedFavorites.add(key);
        return { ok: true, isFavorite: false, message: `Removed "${title}" from Favorites (Demo).` } as unknown as T;
      }
      state.demoRemovedFavorites.delete(key);
      if (title && state.demoAddedFavorites.size < 100) {
        state.demoAddedFavorites.set(key, { id: `fav-demo-${Date.now()}`, title, artist, genre });
      }
      return { ok: true, isFavorite: true, message: `Added "${title}" to Favorites (Demo).` } as unknown as T;
    }

    if (!rawAction.startsWith('/maimai-mobile/') || !/favorite/i.test(rawAction)) {
      throw new Error('Invalid favorite form action');
    }
    const fields: Record<string, string> = {};
    if (rawFields && typeof rawFields === 'object' && !Array.isArray(rawFields)) {
      for (const [k, v] of Object.entries(rawFields as Record<string, unknown>)) {
        if (typeof k === 'string' && k.length > 0 && k.length <= 64 && typeof v === 'string') {
          fields[k] = v.slice(0, 512);
        }
      }
    }
    await postMaimaiForm(
      rawAction,
      fields,
      '/maimai-mobile/record/musicDetail/',
      '/maimai-mobile/record/musicDetail/'
    );
    invalidateCache('/maimai-mobile/home/userOption/favorite/');
    return {
      ok: true,
      isFavorite: !currentlyFavorite,
      message: currentlyFavorite
        ? `Removed "${title}" from SEGA NET Favorites.`
        : `Added "${title}" to SEGA NET Favorites!`,
    } as unknown as T;
  }

  // Recent Records & Detail
  if (pathname === '/api/records') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep({ source: 'demo', records: buildDemoRecords() }) as unknown as T;
    }
    const html = await fetchMaimaiPage('/maimai-mobile/record/', { optional: true });
    return unwrapAssetUrlsDeep({
      source: 'live',
      records: parseRecentRecords(html).map(enrichPlayRecord),
    }) as unknown as T;
  }

  if (pathname.startsWith('/api/records/')) {
    const idx = decodeURIComponent(pathname.slice('/api/records/'.length));
    if (state.mode !== 'live' || !state.authenticated) {
      const found = buildDemoRecords().find((r) => r.idx === idx || r.id === idx);
      return unwrapAssetUrlsDeep(found || {}) as unknown as T;
    }
    const html = await fetchMaimaiPage(`/maimai-mobile/record/playlogDetail/?idx=${encodeURIComponent(idx)}`, {
      optional: true,
    });
    return unwrapAssetUrlsDeep(parsePlaylogDetail(html)) as unknown as T;
  }

  // Cabinet Picture Album
  if (pathname === '/api/album') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep(buildDemoAlbum()) as unknown as T;
    }
    try {
      const albumEpoch = state.authEpoch;
      const html = await fetchMaimaiPage('/maimai-mobile/playerData/photo/', { optional: true });
      if (state.authEpoch !== albumEpoch) throw new Error('SESSION_REVOKED');
      const parsed = parsePhotoAlbum(html, '/maimai-mobile/playerData/photo/');
      // Pre-resolve private cabinet photo URLs using authenticated CapacitorHttp into data URLs
      const resolvedPhotos = await Promise.all(
        parsed.photos.map(async (photo) => {
          const dataUrl = await fetchOnDeviceImageAsDataUrl(photo.imageUrl, albumEpoch);
          return dataUrl ? { ...photo, imageUrl: dataUrl } : unwrapAssetUrlsDeep(photo);
        })
      );
      if (state.authEpoch !== albumEpoch) throw new Error('SESSION_REVOKED');
      return { ...parsed, photos: resolvedPhotos } as unknown as T;
    } catch (e) {
      if (e instanceof Error && e.message === 'PAGE_UNAVAILABLE') {
        return { source: 'live', upstreamRoute: '/maimai-mobile/playerData/photo/', photos: [] } as unknown as T;
      }
      throw e;
    }
  }

  // Events
  if (pathname === '/api/events') {
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep({
        ...DEMO_EVENTS,
        maiMiles: Math.max(0, DEMO_EVENTS.maiMiles - state.demoMilesDelta),
      }) as unknown as T;
    }
    const playerDataHtml = await fetchMaimaiPage('/maimai-mobile/playerData/', { optional: true }).catch(() => undefined);
    const mapHtml = await fetchMaimaiPage('/maimai-mobile/map/', { optional: true }).catch(() => undefined);
    const eventMapHtml = await fetchMaimaiPage('/maimai-mobile/map/eventMap/', { optional: true }).catch(() => undefined);
    const stampHtml = await fetchMaimaiPage('/maimai-mobile/playerData/stampCard/', { optional: true }).catch(() => undefined);
    const shopHtml = await fetchMaimaiPage('/maimai-mobile/shop/', { optional: true }).catch(() => undefined);
    const rankingRes = await fetchFirstAvailable([
      '/maimai-mobile/ranking/deluxeRating/',
      '/maimai-mobile/ranking/totalAchievement/',
      '/maimai-mobile/ranking/',
    ]).catch(() => null);
    return unwrapAssetUrlsDeep(
      parseEventsData({
        playerDataHtml,
        mapHtml,
        eventMapHtml,
        stampHtml,
        rankingHtml: rankingRes?.html,
        shopHtml,
        upstreamRoutes: [
          '/maimai-mobile/map/',
          '/maimai-mobile/map/eventMap/',
          '/maimai-mobile/playerData/',
          '/maimai-mobile/playerData/stampCard/',
          rankingRes?.path || '/maimai-mobile/ranking/deluxeRating/',
        ],
      })
    ) as unknown as T;
  }

  if (pathname === '/api/events/map-detail') {
    const id = qp.get('id') || '';
    const idx = qp.get('idx') || '';
    const detailIdx = qp.get('detailIdx') || '';
    const type: 'Event' | 'Chiho' = qp.get('type') === 'Chiho' ? 'Chiho' : 'Event';
    const hintName = qp.get('name')?.trim() || undefined;
    const hintCurrentKm = qp.get('currentKm') !== null && qp.get('currentKm') !== '' ? Number(qp.get('currentKm')) : undefined;
    const hintTotalKm = qp.get('totalKm') !== null && qp.get('totalKm') !== '' ? Number(qp.get('totalKm')) : undefined;
    const hintCompleted = qp.get('completed') === '1' || qp.get('completed') === 'true' ? true : qp.get('completed') === '0' ? false : undefined;
    const versionHint = qp.get('version')?.trim() || undefined;

    if (state.mode !== 'live' || !state.authenticated) {
      if (hintName && id.startsWith('wiki-')) {
        const wiki = await lookupChihoFromGamerch(hintName, { versionHint, mapType: type }).catch(() => null);
        if (wiki) {
          const curKm = hintCurrentKm ?? 0;
          return unwrapAssetUrlsDeep(
            enrichEventMapDetailWithGamerch(
              {
                id,
                name: wiki.name,
                type,
                releaseVersion: wiki.version,
                period: wiki.period || 'Gamerch Wiki Reference',
                currentKm: curKm,
                totalKm: wiki.totalKm,
                remainingKm: Math.max(0, wiki.totalKm - curKm),
                completed: wiki.totalKm > 0 && curKm > 0 && curKm >= wiki.totalKm,
                hasCompleteBadge: false,
                upstreamUrl: `${baseOrigin}/maimai-mobile/map/`,
                wikiUrl: wiki.wikiUrl,
                wikiEnriched: true,
                milestones: [],
                source: 'demo',
              },
              wiki
            )
          ) as unknown as T;
        }
      }
      const found = DEMO_EVENTS.maps.find((m) => m.id === id || m.idx === idx) || DEMO_EVENTS.maps[0];
      const demoDetail = {
        id: found.id,
        name: found.name,
        type: found.type,
        period: found.endsAt ? `Event Period: Until ${found.endsAt}` : 'Permanent Chiho Area',
        currentKm: found.currentKm,
        totalKm: found.totalKm,
        remainingKm: found.completed ? 0 : Math.max(0, found.totalKm - found.currentKm),
        completed: found.completed,
        hasCompleteBadge: found.completed,
        bannerUrl: found.bannerUrl,
        description: found.rewardSummary,
        upstreamUrl: `${baseOrigin}${found.detailPath || '/maimai-mobile/map/'}`,
        milestones: (found.milestones || []).map((m) => ({
          ...m,
          unlocked: found.completed ? true : m.distanceKm === 0 ? found.currentKm > 0 : found.currentKm >= m.distanceKm,
          remainingToUnlockKm: found.completed || found.currentKm >= m.distanceKm ? 0 : Math.max(0, m.distanceKm - found.currentKm),
        })),
        source: 'demo' as const,
      };
      const wiki = await lookupChihoFromGamerch(found.name, { versionHint, mapType: found.type }).catch(() => null);
      return unwrapAssetUrlsDeep(wiki ? enrichEventMapDetailWithGamerch(demoDetail, wiki) : demoDetail) as unknown as T;
    }

    if (!idx && hintName) {
      const wiki = await lookupChihoFromGamerch(hintName, { versionHint, mapType: type }).catch(() => null);
      if (wiki) {
        const curKm = hintCurrentKm ?? 0;
        return unwrapAssetUrlsDeep(
          enrichEventMapDetailWithGamerch(
            {
              id: id || `wiki-${wiki.normalizedName}`,
              name: wiki.name,
              type,
              releaseVersion: wiki.version,
              period: wiki.period,
              currentKm: curKm,
              totalKm: wiki.totalKm,
              remainingKm: Math.max(0, wiki.totalKm - curKm),
              completed: (Boolean(hintCompleted) && curKm > 0) || (wiki.totalKm > 0 && curKm > 0 && curKm >= wiki.totalKm),
              hasCompleteBadge: Boolean(hintCompleted) && curKm > 0,
              upstreamUrl: `${baseOrigin}/maimai-mobile/map/`,
              wikiUrl: wiki.wikiUrl,
              wikiEnriched: true,
              milestones: [],
              source: 'live',
            },
            wiki
          )
        ) as unknown as T;
      }
    }

    const detailPath =
      type === 'Event'
        ? `/maimai-mobile/map/eventMapDetail/?idx=${encodeURIComponent(idx)}${detailIdx ? `&detailIdx=${encodeURIComponent(detailIdx)}` : ''}`
        : `/maimai-mobile/map/mapDetail/?idx=${encodeURIComponent(idx)}`;
    const html = await fetchMaimaiPage(detailPath, { optional: true });
    const parsed = parseEventMapDetail(html, {
      id: id || `${type}-${idx}`,
      type,
      upstreamUrl: `${baseOrigin}${detailPath}`,
      hintName,
      hintCurrentKm,
      hintTotalKm,
      hintCompleted,
    });
    const wiki = await lookupChihoFromGamerch(parsed.name || hintName || '', { versionHint, mapType: type }).catch(() => null);
    return unwrapAssetUrlsDeep(enrichEventMapDetailWithGamerch(parsed, wiki)) as unknown as T;
  }

  if (pathname === '/api/events/chiho-wiki') {
    await ensureGamerchIndexLoaded();
    return (await searchGamerchChihosByVersion({
      version: qp.get('version') || undefined,
      query: qp.get('q') || undefined,
    })) as unknown as T;
  }

  if (pathname === '/api/news') {
    const region = qp.get('region') || (state.serverId === 'jp' ? 'jp' : 'intl');
    const forceRefresh = qp.get('refresh') === '1' || qp.get('refresh') === 'true';
    const bridgeUrl = qp.get('bridgeUrl') || undefined;
    return (await fetchOfficialNewsOnDevice(region, forceRefresh, bridgeUrl)) as unknown as T;
  }

  // Shop
  if (pathname === '/api/shop') {
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep({
        ...DEMO_SHOP,
        maiMiles: Math.max(0, DEMO_SHOP.maiMiles - state.demoMilesDelta),
        items: DEMO_SHOP.items.map((item) => ({
          ...item,
          owned: item.owned || state.demoShopOwned.has(item.id),
        })),
      }) as unknown as T;
    }
    const shopRes = await fetchFirstAvailable(['/maimai-mobile/shop/', '/maimai-mobile/collection/shop/']);
    if (!shopRes) return { source: 'live', upstreamRoute: '/maimai-mobile/shop/', maiMiles: 0, items: [] } as unknown as T;
    return unwrapAssetUrlsDeep(parseShopData(shopRes.html, shopRes.path)) as unknown as T;
  }

  if (pathname === '/api/shop/exchange' && method === 'POST') {
    if (state.mode !== 'live' || !state.authenticated) {
      const target = DEMO_SHOP.items.find((i) => i.id === body.itemId);
      if (!target) throw new Error('Shop item not found.');
      const balance = Math.max(0, DEMO_SHOP.maiMiles - state.demoMilesDelta);
      if (balance < target.costMiles) throw new Error('Not enough maiMile.');
      state.demoMilesDelta += target.costMiles;
      state.demoShopOwned.add(target.id);
      return { ok: true, message: `Exchanged "${target.name}" (Demo preview).`, remainingMiles: balance - target.costMiles } as unknown as T;
    }
    const resolvedAction = new URL(resolveSameOriginMaimaiUrl(def.origin, String(body.formAction || '')));
    if (!resolvedAction.pathname.startsWith('/maimai-mobile/shop/')) {
      throw new Error('Invalid shop exchange form action.');
    }
    const firstRes = await postMaimaiForm(
      `${resolvedAction.pathname}${resolvedAction.search}`,
      body.formFields || {},
      '/maimai-mobile/shop/'
    );
    const $confirm = cheerio.load(firstRes.text);
    const $cForm = $confirm('form[action*="exchange"], form[action*="shop"]').first();
    if ($cForm.length > 0) {
      const cAction = $cForm.attr('action');
      const cFields: Record<string, string> = {};
      $cForm.find('input[type="hidden"]').each((_, inp) => {
        const n = $confirm(inp).attr('name');
        const v = $confirm(inp).attr('value') ?? '';
        if (n) cFields[n] = v;
      });
      if (cAction && Object.keys(cFields).length > 0) {
        const resolvedConfirm = new URL(resolveSameOriginMaimaiUrl(def.origin, cAction));
        if (resolvedConfirm.pathname.startsWith('/maimai-mobile/shop/')) {
          await postMaimaiForm(`${resolvedConfirm.pathname}${resolvedConfirm.search}`, cFields, firstRes.finalUrl);
        }
      }
    }
    invalidateCache('/maimai-mobile/shop/');
    invalidateCache('/maimai-mobile/collection/');
    return { ok: true, message: 'Shop exchange completed!' } as unknown as T;
  }

  // Circle & FESTA
  if (pathname === '/api/circle') {
    if (state.mode !== 'live' || !state.authenticated) {
      const teams = DEMO_CIRCLE.festa.teams.map((t) => ({
        ...t,
        voted: state.demoFestaVote ? t.id === state.demoFestaVote : t.voted,
      }));
      return unwrapAssetUrlsDeep({ ...DEMO_CIRCLE, festa: { ...DEMO_CIRCLE.festa, teams } }) as unknown as T;
    }
    const circleHtml = await fetchMaimaiPage('/maimai-mobile/circle/', { optional: true }).catch(() => undefined);
    const memberHtml = await fetchMaimaiPage('/maimai-mobile/circle/circleMember/', { optional: true }).catch(() => undefined);
    const rankingHtml = await fetchMaimaiPage('/maimai-mobile/circle/circleRanking/', { optional: true }).catch(() => undefined);
    const rewardHtml = await fetchMaimaiPage('/maimai-mobile/circle/circlePointReward/', { optional: true }).catch(() => undefined);
    const festaRes = await fetchFirstAvailable(['/maimai-mobile/circle/festa/', '/maimai-mobile/circle/festa']).catch(() => null);
    const festaRankingRes = await fetchFirstAvailable(['/maimai-mobile/circle/festa/festaRanking/', '/maimai-mobile/circle/festa/festaRanking']).catch(() => null);
    const festaHistoryRes = await fetchFirstAvailable(['/maimai-mobile/circle/festa/festaHistory/', '/maimai-mobile/circle/festa/festaHistory']).catch(() => null);
    return unwrapAssetUrlsDeep(
      parseCircleData({
        circleHtml,
        memberHtml,
        rankingHtml,
        rewardHtml,
        festaHtml: festaRes?.html,
        festaRankingHtml: festaRankingRes?.html,
        festaHistoryHtml: festaHistoryRes?.html,
        upstreamRoutes: [
          '/maimai-mobile/circle/',
          festaRes?.path || '/maimai-mobile/circle/festa/',
          '/maimai-mobile/circle/circleMember/',
          '/maimai-mobile/circle/circleRanking/',
        ],
      })
    ) as unknown as T;
  }

  if (pathname === '/api/circle/festa/vote' && method === 'POST') {
    if (state.mode !== 'live' || !state.authenticated) {
      state.demoFestaVote = String(body.teamId || '');
      return { ok: true, message: 'Updated CiRCLE FESTA team vote (Demo preview).' } as unknown as T;
    }
    await postMaimaiForm('/maimai-mobile/circle/festa/', { teamId: String(body.teamId || '') }, '/maimai-mobile/circle/festa/');
    invalidateCache('/maimai-mobile/circle/festa');
    return { ok: true, message: 'CiRCLE FESTA vote submitted!' } as unknown as T;
  }

  // Friends
  if (pathname === '/api/friends') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep({ source: 'demo', friends: buildDemoFriends() }) as unknown as T;
    }
    try {
      const page1Html = await fetchMaimaiPage('/maimai-mobile/friend/', { optional: true });
      const first = parseFriendsPage(page1Html);
      const allFriends: FriendItem[] = [...first.friends];
      const seen = new Set(allFriends.map((f) => f.idx || f.name));
      const maxPages = Math.min(first.totalPages, 12);
      for (let p = 1; p < maxPages; p++) {
        try {
          const nextHtml = await fetchMaimaiPage(`/maimai-mobile/friend/pages/?idx=${p}&type=next`, { optional: true });
          for (const f of parseFriendsPage(nextHtml).friends) {
            const key = f.idx || f.name;
            if (!seen.has(key)) {
              seen.add(key);
              allFriends.push(f);
            }
          }
        } catch {
          break;
        }
      }
      return unwrapAssetUrlsDeep({ source: 'live', friends: allFriends }) as unknown as T;
    } catch {
      return { source: 'live', friends: [] } as unknown as T;
    }
  }

  // Friend VS (head-to-head per difficulty)
  if (pathname === '/api/friends/vs') {
    await ensureCatalogLoaded();
    const idx = (qp.get('idx') || '').trim();
    const diffRaw = Number.parseInt(qp.get('diff') || '3', 10);
    const diffIndex: DifficultyIndex =
      diffRaw >= 0 && diffRaw <= 4 ? (diffRaw as DifficultyIndex) : 3;
    const diffNames: Record<DifficultyIndex, 'Basic' | 'Advanced' | 'Expert' | 'Master' | 'Re:MASTER'> = {
      0: 'Basic',
      1: 'Advanced',
      2: 'Expert',
      3: 'Master',
      4: 'Re:MASTER',
    };
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(idx)) {
      throw new Error('Invalid friend idx');
    }
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep({
        source: 'demo',
        friendIdx: idx,
        difficulty: diffNames[diffIndex],
        diffIndex,
        entries: buildDemoFriendVs(idx, diffIndex),
      }) as unknown as T;
    }
    try {
      const html = await fetchMaimaiPage(
        `/maimai-mobile/friend/friendGenreVs/battleStart/?scoreType=2&genre=99&diff=${diffIndex}&idx=${encodeURIComponent(idx)}`,
        { optional: true }
      );
      const parsed = parseFriendVsPage(html, diffIndex).map((entry) => {
        const enriched = enrichSongScore({
          id: entry.id,
          title: entry.title,
          genre: entry.genre,
          difficulty: entry.difficulty,
          diffIndex,
          chartType: entry.chartType,
          level: entry.level,
          levelValue: entry.levelValue,
          achievement: entry.myAchievement ?? entry.rivalAchievement ?? 0,
          rank: 'None',
          fc: '',
          fs: '',
          dxScore: 0,
          dxScoreMax: 0,
          dxStars: 0,
          rating: 0,
        });
        return {
          ...entry,
          level: enriched.level || entry.level,
          levelValue: enriched.levelValue || entry.levelValue,
          jacketUrl: enriched.jacketUrl,
        };
      });
      return unwrapAssetUrlsDeep({
        source: 'live',
        friendIdx: idx,
        difficulty: diffNames[diffIndex],
        diffIndex,
        entries: parsed,
      }) as unknown as T;
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') throw err;
      return {
        source: 'live',
        friendIdx: idx,
        difficulty: diffNames[diffIndex],
        diffIndex,
        entries: [],
      } as unknown as T;
    }
  }

  // Collections
  if (pathname === '/api/collections') {
    if (state.mode !== 'live' || !state.authenticated) {
      const activePresetId = state.demoEquipped.get('Tour Preset') || 'preset-1';
      const presets = DEMO_TOUR_MEMBERS.presets.map((p) => ({
        ...p,
        active: p.id === activePresetId,
      }));
      const activePreset = presets.find((p) => p.active) || presets[0];
      return unwrapAssetUrlsDeep({
        source: 'demo',
        collections: DEMO_COLLECTIONS.map((item) => {
          const eqId = state.demoEquipped.get(item.category);
          return eqId ? { ...item, equipped: item.id === eqId } : item;
        }),
        tourMembers: {
          currentFormation: activePreset ? activePreset.members : DEMO_TOUR_MEMBERS.currentFormation,
          presets,
        },
      }) as unknown as T;
    }
    const iconHtml = await fetchMaimaiPage('/maimai-mobile/collection/', { optional: true }).catch(() => '');
    const plateHtml = await fetchMaimaiPage('/maimai-mobile/collection/nameplate/', { optional: true }).catch(() => '');
    const frameHtml = await fetchMaimaiPage('/maimai-mobile/collection/frame/', { optional: true }).catch(() => '');
    const trophyHtml = await fetchMaimaiPage('/maimai-mobile/collection/trophy/', { optional: true }).catch(() => '');
    const partnerHtml = await fetchMaimaiPage('/maimai-mobile/collection/partner/', { optional: true }).catch(() => '');
    const charaHtml = await fetchMaimaiPage('/maimai-mobile/collection/character/', { optional: true }).catch(() => '');
    const eventCharaHtml = await fetchMaimaiPage('/maimai-mobile/collection/eventCharacter/', { optional: true }).catch(() => '');
    const editCharaHtml = await fetchMaimaiPage('/maimai-mobile/collection/editCharacter/', { optional: true }).catch(() => '');

    // Fetch ALL 5 Title rarity tabs: Normal (default), Bronze (?rare=1), Silver (?rare=2), Gold (?rare=3), Rainbow (?rare=4)
    const titleItemsMap = new Map<string, ReturnType<typeof parseCollections>[number]>();
    const mergeTitleBatch = (parsedTitles: ReturnType<typeof parseCollections>) => {
      for (const t of parsedTitles) {
        const key = t.idx ? `idx:${t.idx}` : `name:${t.name}`;
        const existing = titleItemsMap.get(key);
        if (!existing) {
          titleItemsMap.set(key, t);
        } else {
          titleItemsMap.set(key, {
            ...existing,
            equipped: Boolean(existing.equipped || t.equipped),
            rarity: existing.rarity !== 'Normal' ? existing.rarity : t.rarity,
            idx: existing.idx || t.idx,
            token: existing.token || t.token,
            formAction: existing.formAction || t.formAction,
          });
        }
      }
    };
    mergeTitleBatch(parseCollections(trophyHtml, 'Title', 'Normal'));
    const extraRarityTabs: Array<{ rare: string; hint: 'Bronze' | 'Silver' | 'Gold' | 'Rainbow' }> = [
      { rare: '1', hint: 'Bronze' },
      { rare: '2', hint: 'Silver' },
      { rare: '3', hint: 'Gold' },
      { rare: '4', hint: 'Rainbow' },
    ];
    for (const tab of extraRarityTabs) {
      try {
        const rHtml = await fetchMaimaiPage(`/maimai-mobile/collection/trophy/?rare=${tab.rare}`, {
          optional: true,
        });
        if (rHtml) mergeTitleBatch(parseCollections(rHtml, 'Title', tab.hint));
      } catch (err) {
        if (err instanceof Error && (err.message === 'SESSION_EXPIRED' || err.message === 'SESSION_REVOKED')) {
          throw err;
        }
      }
    }

    const parsedTour = parseTourMembersPage(charaHtml, eventCharaHtml, editCharaHtml);

    return unwrapAssetUrlsDeep({
      source: 'live',
      collections: [
        ...parseCollections(iconHtml, 'Icon'),
        ...parseCollections(plateHtml, 'Nameplate'),
        ...parseCollections(frameHtml, 'Frame'),
        ...Array.from(titleItemsMap.values()),
        ...parseCollections(partnerHtml, 'Partner'),
        ...parsedTour.obtained,
      ],
      tourMembers: parsedTour.formation,
    }) as unknown as T;
  }

  if (pathname === '/api/collections/equip' && method === 'POST') {
    if (state.mode !== 'live' || !state.authenticated) {
      if (body.category && body.id) state.demoEquipped.set(String(body.category), String(body.id));
      return { ok: true, message: `Equipped ${body.category || 'item'} (Demo preview).` } as unknown as T;
    }
    const formAction = String(body.formAction || '');
    const isTourPreset =
      body.category === 'Tour Preset' || formAction.includes('editCharacter/set');
    const fields = isTourPreset
      ? { num: String(body.idx || ''), ...(body.token ? { token: String(body.token) } : {}) }
      : { idx: String(body.idx || ''), ...(body.token ? { token: String(body.token) } : {}) };
    await postMaimaiForm(
      formAction,
      fields,
      isTourPreset ? '/maimai-mobile/collection/editCharacter/' : '/maimai-mobile/collection/',
      '/maimai-mobile/collection/'
    );
    invalidateCache('/maimai-mobile/collection/');
    return { ok: true, message: 'Equipped live!' } as unknown as T;
  }

  // Options
  if (pathname === '/api/options') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      const demoFavs = [
        ...buildDemoAllSongs()
          .slice(0, 6)
          .filter(
            (s) =>
              !state.demoRemovedFavorites.has(`fav-${s.id}`) &&
              !state.demoRemovedFavorites.has(s.title.toLowerCase())
          )
          .map((s) =>
            enrichFavoriteSong({
              id: `fav-${s.id}`,
              title: s.title,
              genre: s.genre,
              artist: s.artist,
              bpm: s.bpm,
              version: s.version,
              jacketUrl: s.jacketUrl,
            })
          ),
        ...Array.from(state.demoAddedFavorites.values()).map(enrichFavoriteSong),
      ];
      return unwrapAssetUrlsDeep({
        ...DEMO_OPTIONS,
        playerName: state.demoPlayerNameOverride || buildDemoProfile().name,
        friendRegistSkip: state.demoFriendRegistOverride || '0',
        favoriteSongs: demoFavs,
        options: DEMO_OPTIONS.options.map((opt) => ({
          ...opt,
          value: state.demoOptionOverrides[opt.key] ?? opt.value,
        })),
      }) as unknown as T;
    }
    const optRes = await fetchFirstAvailable([
      '/maimai-mobile/home/userOption/updateUserOption/',
      '/maimai-mobile/home/userOption/',
    ]);
    const userNameHtml = await fetchMaimaiPage('/maimai-mobile/home/userOption/updateUserName/', { optional: true }).catch(() => undefined);
    const favoriteMusicHtml = await fetchMaimaiPage('/maimai-mobile/home/userOption/favorite/musicList', { optional: true }).catch(() => undefined);
    const friendRegistHtml = await fetchMaimaiPage('/maimai-mobile/home/userOption/updateUserFriendRegistOption/', { optional: true }).catch(() => undefined);
    const parsed = parseUserOptions(optRes?.html || '', optRes?.path || '/maimai-mobile/home/userOption/', {
      userNameHtml,
      favoriteMusicHtml,
      friendRegistHtml,
    });
    return unwrapAssetUrlsDeep({
      ...parsed,
      favoriteSongs: (parsed.favoriteSongs || []).map(enrichFavoriteSong),
    }) as unknown as T;
  }

  if (pathname === '/api/options/update' && method === 'POST') {
    if (state.mode !== 'live' || !state.authenticated) {
      Object.assign(state.demoOptionOverrides, body.values || {});
      return { ok: true, message: 'Cabinet game options updated (Demo preview).' } as unknown as T;
    }
    await postMaimaiForm(
      String(body.formAction || '/maimai-mobile/home/userOption/updateUserOption/update/'),
      { ...(body.hiddenFields || {}), ...(body.values || {}) },
      '/maimai-mobile/home/userOption/updateUserOption/',
      '/maimai-mobile/home/userOption/updateUserOption/'
    );
    invalidateCache('/maimai-mobile/home/userOption/');
    return { ok: true, message: 'Cabinet game options synced live!' } as unknown as T;
  }

  if (pathname === '/api/options/username' && method === 'POST') {
    const cleanName = String(body.userName || '').trim().slice(0, 64);
    if (!cleanName) throw new Error('Player name cannot be empty.');
    if (state.mode !== 'live' || !state.authenticated) {
      state.demoPlayerNameOverride = cleanName;
      return { ok: true, message: `Updated Player Name to "${cleanName}" (Demo preview).` } as unknown as T;
    }
    await postMaimaiForm(
      '/maimai-mobile/home/userOption/updateUserName/update/',
      { userName: cleanName, ...(body.token ? { token: String(body.token) } : {}) },
      '/maimai-mobile/home/userOption/updateUserName/'
    );
    if (state.authenticated) state.playerName = cleanName;
    invalidateCache('/maimai-mobile/home/');
    return { ok: true, message: 'Player Name updated live!' } as unknown as T;
  }

  if (pathname === '/api/options/friend-regist' && method === 'POST') {
    const cleanOption = String(body.userOption || '0').slice(0, 16);
    if (state.mode !== 'live' || !state.authenticated) {
      state.demoFriendRegistOverride = cleanOption;
      return { ok: true, message: 'Friend registration skip setting updated (Demo preview).' } as unknown as T;
    }
    await postMaimaiForm(
      '/maimai-mobile/home/userOption/updateUserFriendRegistOption/update/',
      { userOption: cleanOption, ...(body.token ? { token: String(body.token) } : {}) },
      '/maimai-mobile/home/userOption/updateUserFriendRegistOption/'
    );
    invalidateCache('/maimai-mobile/home/userOption/');
    return { ok: true, message: 'Friend registration skip setting synced live!' } as unknown as T;
  }

  if (pathname === '/api/options/favorite/remove' && method === 'POST') {
    if (state.mode !== 'live' || !state.authenticated) {
      if (body.id) state.demoRemovedFavorites.add(String(body.id));
      return { ok: true, message: 'Removed song from Favorites (Demo preview).' } as unknown as T;
    }
    await postMaimaiForm(
      String(body.removeAction || '/maimai-mobile/home/userOption/favorite/musicList/favoriteDrop/'),
      {
        orderId: String(body.orderId || ''),
        musicId: String(body.musicId || ''),
        ...(body.token ? { token: String(body.token) } : {}),
      },
      '/maimai-mobile/home/userOption/favorite/musicList',
      '/maimai-mobile/home/userOption/favorite/'
    );
    invalidateCache('/maimai-mobile/home/userOption/favorite/');
    return { ok: true, message: 'Removed song from Favorites!' } as unknown as T;
  }

  // Proxy Probe
  if (pathname === '/api/proxy/page') {
    const rawPath = qp.get('path') || '/maimai-mobile/home/';
    const resolved = new URL(resolveSameOriginMaimaiUrl(baseOrigin, rawPath));
    const normalizedPath = `${resolved.pathname}${resolved.search}`;
    if (state.mode !== 'live' || !state.authenticated) {
      const matched = MAIMAI_ROUTES.find((r) => r.path === normalizedPath);
      return {
        path: normalizedPath,
        upstreamUrl: `${baseOrigin}${normalizedPath}`,
        title: matched ? `${matched.title} (Demo Preview)` : `Maiterial Net • ${normalizedPath}`,
        headings: [matched?.title || normalizedPath, 'Running On-Device Internal Server (Demo Mode)'],
        links: MAIMAI_ROUTES.map((r) => ({ text: r.title, path: r.path })),
        textBlocks: [matched?.description || 'Direct on-device bridge to the official NET portal.'],
        source: 'demo',
      } as unknown as T;
    }
    const html = await fetchMaimaiPage(normalizedPath, { optional: true });
    return parseGenericMaimaiPage(html, normalizedPath) as unknown as T;
  }

  throw new Error(`Unsupported on-device API route: ${pathname}`);
}
