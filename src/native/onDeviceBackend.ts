import * as cheerio from 'cheerio';
import {
  enrichEventMapDetailWithGamerch,
  mergeScoreBadgesFromLibrary,
  parseCircleData,
  parseCollections,
  parseEventMapDetail,
  parseEventsData,
  parseFriendsPage,
  parseGenericMaimaiPage,
  parseHomeAndPlayerData,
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
  buildDemoProfile,
  buildDemoRatingBreakdown,
  buildDemoRecords,
  DEMO_CIRCLE,
  DEMO_COLLECTIONS,
  DEMO_EVENTS,
  DEMO_OPTIONS,
  DEMO_SHOP,
  DEMO_TOUR_MEMBERS,
} from '../../server/demoData';
import { MAIMAI_ROUTES } from '../../server/routesMap';
import {
  enrichFavoriteSong,
  enrichPlayRecord,
  enrichSongScore,
  ensureCatalogLoaded,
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
const MAX_IMAGE_CACHE = 80;

const BUILTIN_UPSTREAM_HOSTS = new Set([
  'maimaidx-eng.com',
  'maimaidx.jp',
  'lng-tgk-aime-gw.am-all.net',
  'gw.sega.jp',
  'my-aime.net',
]);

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
  value: string;
  secure: boolean;
  path: string;
  hostOnly: boolean;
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
  authenticated: boolean;
  mode: 'live' | 'demo';
  retention: boolean;
  authKind?: 'sega' | 'cookie';
  savedCredentials?: { sid: string; password: string };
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
  demoEquipped: Map<string, string>;
}

const state: OnDeviceState = {
  authEpoch: 1,
  serverId: 'intl',
  customOrigin: '',
  autoSwitch: true,
  cookies: new Map(),
  authenticated: false,
  mode: 'demo',
  retention: false,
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
  demoEquipped: new Map(),
};

let restorePromise: Promise<void> | null = null;

function serializeCookies(): Array<[string, Array<[string, CookieRecord]>]> {
  const out: Array<[string, Array<[string, CookieRecord]>]> = [];
  for (const [host, jar] of state.cookies.entries()) {
    out.push([host, Array.from(jar.entries())]);
  }
  return out;
}

async function persistSessionIfRemembered(): Promise<void> {
  if (!state.authenticated || state.mode !== 'live' || !state.retention) return;
  const payload: PersistedAuthSession = {
    version: 1,
    serverId: state.serverId,
    customOrigin: state.customOrigin,
    autoSwitch: state.autoSwitch,
    playerName: state.playerName,
    connectedAt: state.connectedAt,
    retention: true,
    authKind: state.authKind || (state.savedCredentials ? 'sega' : 'cookie'),
    ...(state.savedCredentials
      ? { sid: state.savedCredentials.sid, password: state.savedCredentials.password }
      : {}),
    cookies: serializeCookies(),
  };
  await savePersistedAuth(payload);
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
    state.autoSwitch = Boolean(saved.autoSwitch ?? true);
    state.retention = true;
    state.authKind = saved.authKind || (saved.sid && saved.password ? 'sega' : 'cookie');
    if (saved.sid && saved.password) {
      state.savedCredentials = { sid: saved.sid, password: saved.password };
    }
    state.playerName = saved.playerName;
    state.connectedAt = saved.connectedAt;

    state.cookies.clear();
    for (const [host, entries] of saved.cookies || []) {
      if (!host || !Array.isArray(entries)) continue;
      const jar = new Map<string, CookieRecord>();
      for (const [name, rec] of entries) {
        if (name && rec && typeof rec.value === 'string') {
          jar.set(name, {
            value: rec.value,
            secure: Boolean(rec.secure),
            path: rec.path || '/',
            hostOnly: Boolean(rec.hostOnly),
          });
        }
      }
      if (jar.size > 0) state.cookies.set(host, jar);
    }

    if (state.cookies.size > 0 || state.savedCredentials) {
      state.authenticated = true;
      state.mode = 'live';
    }
  })();
  return restorePromise;
}

/**
 * Attempt seamless session recovery when an upstream page redirects to login:
 * 1) Try SEGA's `clal` auto-renewal redirect via `/maimai-mobile/`
 * 2) If `clal` expired and encrypted credentials are saved in Android Keystore, silently re-authenticate
 */
async function tryRecoverExpiredSession(epoch: number): Promise<boolean> {
  const def = getActiveServerDef();
  if (def.id === 'demo') return false;

  // Step 1: Try `clal` auto-renewal first
  try {
    const renew = await fetchWithJar(`${def.origin}/maimai-mobile/`, {}, 12, epoch);
    if (state.authEpoch !== epoch) return false;
    const homeCheck = await selectFirstAimeIfNeeded(def.origin, renew, epoch);
    if (state.authEpoch !== epoch) return false;
    if (homeCheck.ok && homeCheck.homeHtml) {
      cachePage(`${def.origin}/maimai-mobile/home/`, homeCheck.homeHtml);
      await persistSessionIfRemembered();
      return true;
    }
  } catch {
    // fall through to silent credential re-login
  }

  // Step 2: Silent re-login using Keystore-saved credentials (if user enabled auto-login)
  if (!state.savedCredentials) return false;
  const { sid, password } = state.savedCredentials;
  const srv = state.serverId === 'demo' ? 'intl' : state.serverId;
  try {
    state.cookies.clear();
    const attempt = await attemptLoginOnServer(srv, sid, password, true, epoch);
    if (state.authEpoch !== epoch) return false;
    if (attempt.ok && attempt.homeHtml) {
      state.authenticated = true;
      state.mode = 'live';
      state.connectedAt = new Date().toISOString();
      state.lastError = undefined;
      cachePage(`${getActiveServerDef().origin}/maimai-mobile/home/`, attempt.homeHtml);
      try {
        const prof = parseHomeAndPlayerData(attempt.homeHtml);
        if (prof.name) state.playerName = prof.name;
      } catch {
        // ignore
      }
      await persistSessionIfRemembered();
      return true;
    }
  } catch {
    // ignore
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
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    ) {
      return '';
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

function getActiveServerDef(): ServerDef {
  if (state.serverId === 'custom' && state.customOrigin) {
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
  if (state.serverId === 'jp') return BUILTIN_SERVERS.jp;
  if (state.serverId === 'demo') return BUILTIN_SERVERS.demo;
  return BUILTIN_SERVERS.intl;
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

function isAllowedRedirectHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (BUILTIN_UPSTREAM_HOSTS.has(h)) return true;
  if (h.endsWith('.am-all.net') || h.endsWith('.sega.jp') || h.endsWith('.sega.com')) return true;
  if (state.serverId === 'custom' && state.customOrigin) {
    try {
      if (new URL(state.customOrigin).hostname.toLowerCase() === h) return true;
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

function storeSetCookies(requestUrl: string, setCookies: string[], expectedEpoch: number): void {
  if (state.authEpoch !== expectedEpoch) return;
  const reqUrl = new URL(requestUrl);
  const reqHost = reqUrl.hostname.toLowerCase();

  for (const raw of setCookies) {
    const parts = raw.split(';').map((p) => p.trim());
    const [pair, ...attrs] = parts;
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();

    let domain = reqHost;
    let hostOnly = true;
    let cookiePath = defaultCookiePath(reqUrl.pathname);
    let secure = false;
    let expired = false;

    for (const attr of attrs) {
      const lower = attr.toLowerCase();
      if (lower.startsWith('domain=')) {
        const cand = attr.slice(7).trim().replace(/^\./, '').toLowerCase();
        if (cand && !isPublicSuffix(cand) && (reqHost === cand || reqHost.endsWith(`.${cand}`))) {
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
        const sec = parseInt(attr.slice(8).trim(), 10);
        if (!Number.isNaN(sec) && sec <= 0) expired = true;
      } else if (lower.startsWith('expires=')) {
        const dt = Date.parse(attr.slice(8).trim());
        if (!Number.isNaN(dt) && dt <= Date.now()) expired = true;
      }
    }

    if (!domain) continue;
    if (!state.cookies.has(domain)) state.cookies.set(domain, new Map());
    const jar = state.cookies.get(domain)!;
    if (expired || value === '' || value.toLowerCase() === 'deleted') {
      jar.delete(name);
    } else {
      jar.set(name, { value, secure, path: cookiePath, hostOnly });
    }
  }
}

function getCookieHeader(targetUrl: string): string {
  const parsed = new URL(targetUrl);
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '/';
  const isHttps = parsed.protocol === 'https:';
  const collected = new Map<string, string>();

  for (const [domain, jar] of state.cookies.entries()) {
    const exact = host === domain;
    const sub = host.endsWith(`.${domain}`);
    if (!exact && !sub) continue;

    for (const [k, rec] of jar.entries()) {
      if (rec.hostOnly && !exact) continue;
      if (rec.secure && !isHttps) continue;
      const pathOk =
        pathname === rec.path ||
        (pathname.startsWith(rec.path) &&
          (rec.path.endsWith('/') || pathname[rec.path.length] === '/'));
      if (!pathOk) continue;
      collected.set(k, rec.value);
    }
  }

  return Array.from(collected.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function resolveSameOriginMaimaiUrl(origin: string, rawPath: string): string {
  const originUrl = new URL(origin);
  const resolved = new URL(rawPath, originUrl);
  if (resolved.origin !== originUrl.origin) {
    throw new Error('FORBIDDEN_CROSS_ORIGIN_TARGET');
  }
  if (!resolved.pathname.startsWith('/maimai-mobile/')) {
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
    if (curParsed.protocol !== 'https:') {
      throw new Error('Only HTTPS upstream requests are allowed.');
    }
    if (!isAllowedRedirectHost(curParsed.hostname)) {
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
      if (nextUrl.protocol !== 'https:') {
        throw new Error('Blocked HTTPS-to-HTTP redirect downgrade.');
      }
      if (!isAllowedRedirectHost(nextUrl.hostname)) {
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
  const prevServer = state.serverId;
  state.serverId = serverId;
  const def = getActiveServerDef();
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

    if (loginRes.finalUrl.includes('am-all.net') && /error|incorrect|invalid|誤り/i.test(loginRes.text)) {
      return { ok: false, error: 'Invalid SEGA ID or password.' };
    }

    const homeCheck = await selectFirstAimeIfNeeded(origin, loginRes, epoch);
    if (!homeCheck.ok) {
      state.serverId = prevServer;
      return homeCheck;
    }
    return homeCheck;
  } catch (err) {
    state.serverId = prevServer;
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
  autoSwitch?: boolean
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
      state.cookies.clear();
      const attempt = await attemptLoginOnServer(srv, sid, password, retention, epoch);
      if (attempt.ok && attempt.homeHtml) {
        const switchedServer = srv !== startServer;
        state.serverId = srv;
        state.authenticated = true;
        state.mode = 'live';
        state.retention = retention;
        state.authKind = 'sega';
        state.savedCredentials = retention ? { sid, password } : undefined;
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
          await persistSessionIfRemembered();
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
      .replace(/^Cookie:\s*/i, '')
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.includes('='));

    if (pairs.length === 0) {
      return { ok: false, error: 'Please paste a valid Cookie string from the official NET portal.' };
    }

    for (const srv of candidates) {
      state.serverId = srv;
      const def = getActiveServerDef();
      const host = new URL(def.origin).hostname.toLowerCase();
      state.cookies.clear();
      const jar = new Map<string, CookieRecord>();
      for (const pair of pairs) {
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (name && value) {
          jar.set(name, { value, secure: true, path: '/', hostOnly: true });
        }
      }
      state.cookies.set(host, jar);

      try {
        const res = await fetchWithJar(`${def.origin}/maimai-mobile/home/`, {}, 12, epoch);
        if (!isAuthErrorPage(res.finalUrl, res.text) && !isGenericErrorPage(res.finalUrl, res.text)) {
          const switchedServer = srv !== startServer;
          state.authenticated = true;
          state.mode = 'live';
          state.retention = retention;
          state.authKind = 'cookie';
          state.savedCredentials = undefined;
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
            await persistSessionIfRemembered();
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
      } catch {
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
      state.authenticated = false;
      state.mode = 'demo';
      throw new Error('SESSION_EXPIRED');
    }
    if (isGenericErrorPage(res.finalUrl, res.text)) {
      if (opts?.optional) throw new Error('PAGE_UNAVAILABLE');
      throw new Error('Upstream page error.');
    }
    cachePage(url, res.text);
    void persistSessionIfRemembered();
    return res.text;
  });
}

async function fetchFirstAvailable(paths: string[]): Promise<{ path: string; html: string } | null> {
  for (const p of paths) {
    try {
      const html = await fetchMaimaiPage(p, { optional: true });
      return { path: p, html };
    } catch (e) {
      if (e instanceof Error && e.message === 'SESSION_EXPIRED') throw e;
    }
  }
  return null;
}

async function postMaimaiForm(
  targetPath: string,
  fields: Record<string, string>,
  refererPath = '/maimai-mobile/home/'
): Promise<{ finalUrl: string; text: string }> {
  return enqueueTask(async (epoch) => {
    if (!state.authenticated || state.mode !== 'live' || state.authEpoch !== epoch) {
      throw new Error('NOT_AUTHENTICATED');
    }
    const def = getActiveServerDef();
    const url = resolveSameOriginMaimaiUrl(def.origin, targetPath);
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
          resolveSameOriginMaimaiUrl(activeDef.origin, targetPath),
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
    void persistSessionIfRemembered();
    return { finalUrl: res.finalUrl, text: res.text };
  });
}

/**
 * Fetch an image natively via CapacitorHttp (with session cookies for SEGA hosts, no cookies for CDN)
 * and return a canvas/download-safe data:image/...;base64,... URL.
 */
export async function fetchOnDeviceImageAsDataUrl(rawUrl: string): Promise<string | null> {
  let target = rawUrl;
  if (target.startsWith('/api/asset?')) {
    const qs = new URLSearchParams(target.split('?')[1] || '');
    target = qs.get('url') || '';
  }
  if (!target) return null;
  if (target.startsWith('data:image/')) return target;
  if (!target.startsWith('https://')) return null;

  const cached = state.imageCache.get(target);
  if (cached) return cached;

  const parsed = new URL(target);
  const isCdn = parsed.hostname.toLowerCase() === 'dp4p6x0xfi5o9.cloudfront.net';
  const def = getActiveServerDef();
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT };
  if (!isCdn) {
    headers.Referer = `${def.id === 'demo' ? 'https://maimaidx-eng.com' : def.origin}/maimai-mobile/home/`;
    if (state.authenticated && state.mode === 'live') {
      const ck = getCookieHeader(target);
      if (ck) headers.Cookie = ck;
    }
  }

  const dataUrl = await nativeFetchImageAsDataUrl(target, headers);
  if (dataUrl) {
    if (state.imageCache.size >= MAX_IMAGE_CACHE) {
      const firstKey = state.imageCache.keys().next().value;
      if (firstKey) state.imageCache.delete(firstKey);
    }
    state.imageCache.set(target, dataUrl);
  }
  return dataUrl;
}

/**
 * Unwrap `/api/asset?url=...` into direct HTTPS URLs for fast <img> rendering on Android.
 */
function unwrapAssetUrlsDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('/api/asset?')) {
      const qs = new URLSearchParams(value.split('?')[1] || '');
      return (qs.get('url') || value) as unknown as T;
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
    if (nextId !== 'custom') state.customOrigin = '';
    else if (typeof body.customOrigin === 'string') {
      state.customOrigin = normalizeCustomOrigin(body.customOrigin);
    }
    if (typeof body.autoSwitch === 'boolean') state.autoSwitch = body.autoSwitch;
    if (nextId !== state.serverId) {
      state.authEpoch++;
      state.authenticated = false;
      state.mode = 'demo';
      state.retention = false;
      state.savedCredentials = undefined;
      state.cookies.clear();
      invalidateCache();
      await clearPersistedAuth();
    }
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

  if (pathname === '/api/auth/login' && method === 'POST') {
    const res = await loginWithSegaIdOnDevice(
      String(body.sid || ''),
      String(body.password || ''),
      Boolean(body.retention ?? true),
      body.serverId,
      body.autoSwitch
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
    state.authEpoch++;
    state.authenticated = false;
    state.mode = 'demo';
    state.retention = false;
    state.authKind = undefined;
    state.savedCredentials = undefined;
    state.playerName = undefined;
    state.connectedAt = undefined;
    state.cookies.clear();
    state.imageCache.clear();
    invalidateCache();
    await clearPersistedAuth();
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
    const homeHtml = await fetchMaimaiPage('/maimai-mobile/home/');
    const playerHtml = await fetchMaimaiPage('/maimai-mobile/playerData/', { optional: true }).catch(() => undefined);
    const friendCodeHtml = await fetchMaimaiPage('/maimai-mobile/friend/userFriendCode/', { optional: true }).catch(() => undefined);
    const profile = parseHomeAndPlayerData(homeHtml, playerHtml, friendCodeHtml);
    const regionKey: 'intl' | 'jp' = state.serverId === 'jp' ? 'jp' : 'intl';
    const chartTotals = getCatalogChartTotals(regionKey);
    profile.clearSummary.chartTotals = chartTotals;
    if (!profile.clearSummary.totalCharts || profile.clearSummary.totalCharts <= 0) {
      profile.clearSummary.totalCharts = chartTotals.All;
    }
    if (state.authenticated) state.playerName = profile.name;
    if (profile.iconUrl) {
      const dataUrl = await fetchOnDeviceImageAsDataUrl(profile.iconUrl);
      if (dataUrl) profile.iconUrl = dataUrl;
    }
    return unwrapAssetUrlsDeep(profile) as unknown as T;
  }

  // Rating (B50)
  if (pathname === '/api/rating') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      return unwrapAssetUrlsDeep(buildDemoRatingBreakdown()) as unknown as T;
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
    const hasValidDiff = /^[0-4]$/.test(diffParam) && Number.isInteger(parsedDiff);

    if (state.mode !== 'live' || !state.authenticated) {
      const all = buildDemoAllSongs();
      return unwrapAssetUrlsDeep({
        source: 'demo',
        songs: hasValidDiff ? all.filter((s) => s.diffIndex === parsedDiff) : all,
      }) as unknown as T;
    }

    const diffs: DifficultyIndex[] = hasValidDiff ? [parsedDiff as DifficultyIndex] : [2, 3, 4];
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
      const html = await fetchMaimaiPage('/maimai-mobile/playerData/photo/', { optional: true });
      const parsed = parsePhotoAlbum(html, '/maimai-mobile/playerData/photo/');
      // Pre-resolve private cabinet photo URLs using authenticated CapacitorHttp into data URLs
      const resolvedPhotos = await Promise.all(
        parsed.photos.map(async (photo) => {
          const dataUrl = await fetchOnDeviceImageAsDataUrl(photo.imageUrl);
          return dataUrl ? { ...photo, imageUrl: dataUrl } : unwrapAssetUrlsDeep(photo);
        })
      );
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
        ? `/maimai-mobile/map/eventMapDetail/?idx=${encodeURIComponent(idx)}`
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

    const titleItemsMap = new Map<string, ReturnType<typeof parseCollections>[number]>();
    for (const t of parseCollections(trophyHtml, 'Title')) {
      titleItemsMap.set(t.idx || t.name, t);
    }
    if (trophyHtml) {
      const $t = cheerio.load(trophyHtml);
      const genreOpts = $t('select[name="genre"] option')
        .map((_, o) => $t(o).attr('value') || '')
        .get()
        .filter((v) => v && v !== '0');
      const targetGenres = genreOpts.includes('99')
        ? ['99']
        : Array.from(new Set(genreOpts)).slice(0, 8);
      for (const g of targetGenres) {
        try {
          const gHtml = await fetchMaimaiPage(
            `/maimai-mobile/collection/trophy/?genre=${encodeURIComponent(g)}`,
            { optional: true }
          );
          for (const t of parseCollections(gHtml, 'Title')) {
            const key = t.idx || t.name;
            if (!titleItemsMap.has(key)) titleItemsMap.set(key, t);
          }
        } catch {
          // Non-fatal
        }
      }
    }

    const parsedTour = parseTourMembersPage(charaHtml);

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
    await postMaimaiForm(
      String(body.formAction || ''),
      { idx: String(body.idx || ''), ...(body.token ? { token: String(body.token) } : {}) },
      '/maimai-mobile/collection/'
    );
    invalidateCache('/maimai-mobile/collection/');
    return { ok: true, message: 'Equipped live!' } as unknown as T;
  }

  // Options
  if (pathname === '/api/options') {
    await ensureCatalogLoaded();
    if (state.mode !== 'live' || !state.authenticated) {
      const demoFavs = buildDemoAllSongs()
        .slice(0, 6)
        .filter((s) => !state.demoRemovedFavorites.has(`fav-${s.id}`))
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
        );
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
      '/maimai-mobile/home/userOption/favorite/musicList'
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
