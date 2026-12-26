import crypto from 'node:crypto';
import net from 'node:net';
import * as cheerio from 'cheerio';
import {
  normalizeCustomOrigin,
  probeAllServers,
  readResponseBufferWithLimit,
  readResponseTextWithLimit,
  resolveServerDefinition,
  safeFetch,
} from './servers.js';
import type { ServerId } from '../src/types/maimai.js';

const AUTH_ORIGIN = 'https://lng-tgk-aime-gw.am-all.net';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface CookieRecord {
  name: string;
  value: string;
  secure: boolean;
  path: string;
  hostOnly: boolean;
  expiresAt?: number;
}

export interface SessionState {
  id: string;
  ephemeralDemo?: boolean;
  createdAt: number;
  lastAccessAt: number;
  authEpoch: number;
  abortController: AbortController;
  serverId: ServerId;
  customOrigin: string;
  autoSwitch: boolean;
  lastSwitchReason?: string;
  cookies: Map<string, Map<string, CookieRecord>>; // normalized lowercase domain -> (cookieKey -> CookieRecord)
  authenticated: boolean;
  mode: 'live' | 'demo';
  playerName?: string;
  connectedAt?: string;
  aimeCards?: Array<{ idx: string; name: string }>;
  lastError?: string;
  discoveredPaths: Set<string>;
  pageCache: Map<string, { html: string; bytes: number; fetchedAt: number }>;
  pageCacheBytes: number;
  lastVisitedUrl: string;
  queue: Promise<unknown>;
  queueDepth: number;
  lastRequestAt: number;
}

const PAGE_CACHE_TTL_MS = 1000 * 60 * 5;
const HUMAN_PACE_MS = 350;
const SESSION_IDLE_TTL_MS = 1000 * 60 * 60 * 24; // 24h idle TTL
const SESSION_ABS_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7d absolute TTL
const MAX_SESSIONS = 200;
const MAX_PAGE_CACHE_ENTRIES = 60;
const MAX_PAGE_CACHE_BYTES = 10 * 1024 * 1024; // 10 MB per session
const MAX_DISCOVERED_PATHS = 200;
const MAX_QUEUE_DEPTH = 16;
const MAX_COOKIE_DOMAINS = 12;
const MAX_COOKIES_PER_DOMAIN = 60;
const MAX_RAW_COOKIE_STRING_LEN = 16 * 1024;
const MAX_CONCURRENT_ASSETS = 16;
const MAX_QUEUED_ASSETS = 256;
const ASSET_QUEUE_WAIT_MS = 15_000;
const FETCH_TIMEOUT_MS = 15_000;
const ASSET_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_ASSET_BYTES = 8 * 1024 * 1024;
const PUBLIC_ASSET_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const PUBLIC_ASSET_CACHE_MAX_ENTRIES = 500;
const PUBLIC_ASSET_CACHE_MAX_BYTES = 30 * 1024 * 1024; // 30 MB
const PUBLIC_ASSET_MAX_ENTRY_BYTES = 2 * 1024 * 1024; // 2 MB

let activeAssetFetches = 0;
const assetWaitQueue: Array<() => void> = [];

interface PublicAssetCacheEntry {
  buffer: Buffer;
  contentType: string;
  expiresAt: number;
}

const PUBLIC_CACHEABLE_ASSET_HOSTS = new Set([
  'maimaidx-eng.com',
  'maimaidx.jp',
  'dp4p6x0xfi5o9.cloudfront.net',
]);

const publicAssetCache = new Map<string, PublicAssetCacheEntry>();
let publicAssetCacheBytes = 0;
const inflightPublicAssets = new Map<
  string,
  Promise<{ buffer: Buffer; contentType: string; usedCookies: boolean }>
>();

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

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

const SAFE_ASSET_MEDIA_PREFIXES = [
  '/maimai-mobile/img/',
  '/maimai-mobile/record/photo/',
  '/maimai-mobile/playerData/photo/',
  '/maimai/img/',
  '/maimai/jacket/',
];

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
  'net.au',
  'com.sg',
  'com.tw',
  'com.hk',
  'com.cn',
  'co.kr',
  'co.id',
  'co.nz',
  'com.br',
  'cloudfront.net',
  'github.io',
  'pages.dev',
  'workers.dev',
  'appspot.com',
]);

const sessions = new Map<string, SessionState>();
const onSessionDestroyedListeners: Array<(sessionId: string) => void> = [];

const STATELESS_DEMO_SESSION: SessionState = {
  id: 'demo-stateless',
  ephemeralDemo: true,
  createdAt: 0,
  lastAccessAt: 0,
  authEpoch: 1,
  abortController: new AbortController(),
  serverId: 'intl',
  customOrigin: '',
  autoSwitch: true,
  cookies: new Map(),
  authenticated: false,
  mode: 'demo',
  discoveredPaths: new Set(),
  pageCache: new Map(),
  pageCacheBytes: 0,
  lastVisitedUrl: 'https://maimaidx-eng.com/maimai-mobile/home/',
  queue: Promise.resolve(),
  queueDepth: 0,
  lastRequestAt: 0,
};

export function onSessionDestroyed(listener: (sessionId: string) => void): void {
  onSessionDestroyedListeners.push(listener);
}

function isSessionExpired(session: SessionState, now = Date.now()): boolean {
  return (
    now - session.lastAccessAt > SESSION_IDLE_TTL_MS ||
    now - session.createdAt > SESSION_ABS_TTL_MS
  );
}

function evictSessionById(id: string, sess: SessionState): void {
  clearSessionAuth(sess);
  sessions.delete(id);
  for (const fn of onSessionDestroyedListeners) fn(id);
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [id, sess] of sessions.entries()) {
    if (isSessionExpired(sess, now)) {
      evictSessionById(id, sess);
    }
  }
  while (sessions.size >= MAX_SESSIONS) {
    // Always evict unauthenticated demo sessions before ever touching authenticated live sessions
    let candidateId: string | null = null;
    let candidateTime = Infinity;
    for (const [id, sess] of sessions.entries()) {
      if (!sess.authenticated && sess.lastAccessAt < candidateTime) {
        candidateTime = sess.lastAccessAt;
        candidateId = id;
      }
    }
    if (!candidateId) {
      for (const [id, sess] of sessions.entries()) {
        if (sess.lastAccessAt < candidateTime) {
          candidateTime = sess.lastAccessAt;
          candidateId = id;
        }
      }
    }
    if (!candidateId) break;
    const victim = sessions.get(candidateId);
    if (victim) evictSessionById(candidateId, victim);
    else sessions.delete(candidateId);
  }
}

export function getExistingSession(sessionId?: unknown): SessionState | null {
  const now = Date.now();
  if (typeof sessionId === 'string' && /^[a-f0-9]{48}$/.test(sessionId)) {
    const existing = sessions.get(sessionId);
    if (existing && !isSessionExpired(existing, now)) {
      existing.lastAccessAt = now;
      return existing;
    }
    if (existing) {
      evictSessionById(sessionId, existing);
    }
  }
  return null;
}

export function getStatelessDemoSession(): SessionState {
  return STATELESS_DEMO_SESSION;
}

// Strict server-issued session lookup: never adopt unknown caller-supplied session IDs (prevents session fixation)
export function getOrCreateSession(sessionId?: unknown): SessionState {
  const existing = getExistingSession(sessionId);
  if (existing) return existing;

  const now = Date.now();
  pruneSessions();
  const id = crypto.randomBytes(24).toString('hex');
  const session: SessionState = {
    id,
    createdAt: now,
    lastAccessAt: now,
    authEpoch: 1,
    abortController: new AbortController(),
    serverId: 'intl',
    customOrigin: '',
    autoSwitch: true,
    cookies: new Map(),
    authenticated: false,
    mode: 'demo',
    discoveredPaths: new Set(),
    pageCache: new Map(),
    pageCacheBytes: 0,
    lastVisitedUrl: 'https://maimaidx-eng.com/maimai-mobile/home/',
    queue: Promise.resolve(),
    queueDepth: 0,
    lastRequestAt: 0,
  };
  sessions.set(id, session);
  return session;
}

// Rotate session ID on privilege escalation (login / cookie sync) atomically
export function rotateSessionId(session: SessionState): SessionState {
  const oldId = session.id;
  if (!sessions.has(oldId) || !session.authenticated) {
    throw new Error('SESSION_REVOKED');
  }
  const newId = crypto.randomBytes(24).toString('hex');
  sessions.delete(oldId);
  session.id = newId;
  session.lastAccessAt = Date.now();
  sessions.set(newId, session);
  // Clean up any demo state keyed to the old pre-auth session ID
  for (const fn of onSessionDestroyedListeners) fn(oldId);
  return session;
}

export function getActiveServerDef(session: SessionState) {
  return resolveServerDefinition(session.serverId, session.customOrigin);
}

export function clearSessionAuth(session: SessionState): void {
  if (session.ephemeralDemo) return;
  session.authEpoch += 1;
  try {
    session.abortController.abort();
  } catch {
    // ignore
  }
  session.abortController = new AbortController();
  session.cookies.clear();
  session.authenticated = false;
  session.mode = 'demo';
  session.playerName = undefined;
  session.connectedAt = undefined;
  session.aimeCards = undefined;
  session.lastError = undefined;
  session.discoveredPaths.clear();
  session.pageCache.clear();
  session.pageCacheBytes = 0;
  session.customOrigin = '';
  session.serverId = 'intl';
}

export function destroySession(session: SessionState): void {
  if (session.ephemeralDemo) return;
  const oldId = session.id;
  clearSessionAuth(session);
  sessions.delete(oldId);
  for (const fn of onSessionDestroyedListeners) fn(oldId);
}

export function invalidateSessionCache(session: SessionState, pathPrefix?: string): void {
  if (session.ephemeralDemo) return;
  if (!pathPrefix) {
    session.pageCache.clear();
    session.pageCacheBytes = 0;
    return;
  }
  for (const [key, entry] of session.pageCache.entries()) {
    if (key.startsWith(pathPrefix)) {
      session.pageCache.delete(key);
      session.pageCacheBytes = Math.max(0, session.pageCacheBytes - entry.bytes);
    }
  }
}

export function switchSessionServer(
  session: SessionState,
  nextServerId: ServerId,
  customOrigin?: string,
  autoSwitch?: boolean,
  reason?: string
): void {
  if (session.ephemeralDemo) return;
  const prevOrigin = session.customOrigin;
  const nextCustomOrigin =
    nextServerId === 'custom'
      ? customOrigin !== undefined
        ? normalizeCustomOrigin(customOrigin)
        : session.customOrigin
      : '';

  if (autoSwitch !== undefined) {
    session.autoSwitch = Boolean(autoSwitch);
  }

  const changedServer = session.serverId !== nextServerId || prevOrigin !== nextCustomOrigin;
  if (changedServer || nextServerId === 'demo') {
    session.authEpoch += 1;
    try {
      session.abortController.abort();
    } catch {
      // ignore
    }
    session.abortController = new AbortController();
    session.cookies.clear();
    session.authenticated = false;
    session.mode = 'demo';
    session.playerName = undefined;
    session.connectedAt = undefined;
    session.aimeCards = undefined;
    session.pageCache.clear();
    session.pageCacheBytes = 0;
    session.discoveredPaths.clear();
  }

  session.customOrigin = nextCustomOrigin;
  session.serverId = nextServerId;
  if (reason) session.lastSwitchReason = reason;
}

function enqueueSessionTask<T>(session: SessionState, task: (epoch: number) => Promise<T>): Promise<T> {
  if (session.queueDepth >= MAX_QUEUE_DEPTH) {
    return Promise.reject(new Error('QUEUE_OVERFLOW'));
  }
  const scheduledEpoch = session.authEpoch;
  session.queueDepth += 1;
  const run = async (): Promise<T> => {
    try {
      if (session.authEpoch !== scheduledEpoch) {
        throw new Error('SESSION_REVOKED');
      }
      const gap = HUMAN_PACE_MS - (Date.now() - session.lastRequestAt);
      if (gap > 0) {
        await new Promise((r) => setTimeout(r, gap));
      }
      if (session.authEpoch !== scheduledEpoch) {
        throw new Error('SESSION_REVOKED');
      }
      try {
        return await task(scheduledEpoch);
      } finally {
        session.lastRequestAt = Date.now();
      }
    } finally {
      session.queueDepth = Math.max(0, session.queueDepth - 1);
    }
  };
  const next = session.queue.then(run, run);
  session.queue = next.catch(() => {});
  return next;
}

function isPublicSuffixDomain(domain: string): boolean {
  const parts = domain.split('.').filter(Boolean);
  if (parts.length < 2) return true;
  if (parts.length === 2 && PUBLIC_SUFFIX_2L.has(domain)) return true;
  return false;
}

function isValidCookieDomainForHost(cookieDomain: string, responseHost: string): boolean {
  const d = cookieDomain.toLowerCase().replace(/^\./, '').trim();
  const h = responseHost.toLowerCase().trim();
  if (!d || !h || net.isIP(h) !== 0 || isPublicSuffixDomain(d)) return false;
  return h === d || h.endsWith(`.${d}`);
}

function makeCookieKey(path: string, hostOnly: boolean, name: string): string {
  return `${path}|${hostOnly ? '1' : '0'}|${name}`;
}

function storeCookiesFromResponse(
  session: SessionState,
  url: string,
  response: Response,
  expectedEpoch: number
): void {
  if (session.authEpoch !== expectedEpoch || session.ephemeralDemo) return;
  const parsedUrl = new URL(url);
  const defaultHost = parsedUrl.hostname.toLowerCase();
  const isHttpsReq = parsedUrl.protocol === 'https:';
  const isCustomHost = Boolean(
    session.customOrigin && new URL(session.customOrigin).hostname.toLowerCase() === defaultHost
  );
  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];

  if (setCookies.length === 0) return;

  for (const raw of setCookies) {
    const segments = raw.split(';').map((s) => s.trim());
    const firstSegment = segments[0];
    if (!firstSegment) continue;
    const eqIdx = firstSegment.indexOf('=');
    if (eqIdx <= 0) continue;

    const name = firstSegment.slice(0, eqIdx).trim();
    const val = firstSegment.slice(eqIdx + 1).trim();
    if (!SAFE_COOKIE_NAME_RE.test(name) || UNSAFE_HEADER_CHARS_RE.test(val)) continue;

    let domain = defaultHost;
    let hostOnly = true;
    let cookiePath = '/';
    let secure = false;
    let expired = false;
    let expiresAt: number | undefined;
    let domainRejected = false;
    let hasDomainAttr = false;

    for (const attr of segments.slice(1)) {
      const lower = attr.toLowerCase();
      if (lower.startsWith('domain=')) {
        hasDomainAttr = true;
        const d = attr.slice(7).trim().replace(/^\./, '').toLowerCase();
        if (d) {
          if (isCustomHost || !isValidCookieDomainForHost(d, defaultHost)) {
            domainRejected = true;
            break;
          }
          domain = d;
          hostOnly = false;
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
        const expDate = Date.parse(attr.slice(8).trim());
        if (!Number.isNaN(expDate)) {
          if (expDate <= Date.now()) expired = true;
          else if (expiresAt === undefined) expiresAt = expDate;
        }
      }
    }

    if (domainRejected) continue;
    if (name.startsWith('__Secure-') && (!secure || !isHttpsReq)) continue;
    if (name.startsWith('__Host-') && (!secure || !isHttpsReq || hasDomainAttr || cookiePath !== '/')) {
      continue;
    }

    if (!session.cookies.has(domain)) {
      if (session.cookies.size >= MAX_COOKIE_DOMAINS) continue;
      session.cookies.set(domain, new Map());
    }
    // Ensure SEGA's long-lived `clal` auto-login cookie stays readable across /common_auth/* on am-all.net
    if (name.toLowerCase() === 'clal' && domain === 'lng-tgk-aime-gw.am-all.net') {
      cookiePath = '/';
    }

    const jar = session.cookies.get(domain)!;
    const key = makeCookieKey(cookiePath, hostOnly, name);
    if (val === '' || expired) {
      jar.delete(key);
    } else {
      if (!jar.has(key) && jar.size >= MAX_COOKIES_PER_DOMAIN) continue;
      jar.set(key, { name, value: val, secure, path: cookiePath, hostOnly, expiresAt });
    }
  }
}

function getCookieHeader(session: SessionState, url: string): string {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  const reqPath = parsed.pathname || '/';
  const isHttps = parsed.protocol === 'https:';
  const now = Date.now();
  const matches: Array<{ name: string; value: string; exact: boolean; pathLen: number }> = [];

  for (const [storedDomain, jar] of session.cookies.entries()) {
    const exact = host === storedDomain;
    const sub = net.isIP(host) === 0 && host.endsWith(`.${storedDomain}`);
    if (!exact && !sub) continue;

    for (const [key, rec] of jar.entries()) {
      if (rec.expiresAt !== undefined && rec.expiresAt <= now) {
        jar.delete(key);
        continue;
      }
      if (rec.hostOnly && !exact) continue;
      if (rec.secure && !isHttps) continue;
      // RFC 6265 §5.1.4 path-match boundary check
      const pathOk =
        reqPath === rec.path ||
        (reqPath.startsWith(rec.path) &&
          (rec.path.endsWith('/') || reqPath[rec.path.length] === '/'));
      if (!pathOk) continue;
      matches.push({ name: rec.name, value: rec.value, exact, pathLen: rec.path.length });
    }
  }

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

function recordDiscoveredLinks(session: SessionState, html: string, expectedEpoch: number): void {
  if (session.authEpoch !== expectedEpoch || session.ephemeralDemo) return;
  const matches = html.matchAll(/href="(?:https?:\/\/[^/]+)?(\/maimai-mobile\/[^"#?]+)"/gi);
  for (const m of matches) {
    if (session.discoveredPaths.size >= MAX_DISCOVERED_PATHS) break;
    if (m[1]) session.discoveredPaths.add(m[1]);
  }
}

function isAllowedRedirectUrl(session: SessionState, parsed: URL): boolean {
  if (parsed.username || parsed.password) return false;
  const h = parsed.hostname.toLowerCase();
  if (BUILTIN_UPSTREAM_HOSTS.has(h)) {
    return parsed.protocol === 'https:' && (parsed.port === '' || parsed.port === '443');
  }
  if (session.serverId === 'custom' && session.customOrigin) {
    try {
      const cu = new URL(session.customOrigin);
      if (cu.origin === parsed.origin) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export function resolveSameOriginMaimaiUrl(
  origin: string,
  rawPath: string,
  requiredPrefix = '/maimai-mobile/'
): string {
  const base = new URL(origin);
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error('INVALID_UPSTREAM_PATH');
  }
  const resolved = new URL(rawPath.trim(), base);
  if (resolved.origin !== base.origin) {
    throw new Error('FORBIDDEN_CROSS_ORIGIN_TARGET');
  }
  if (!resolved.pathname.startsWith(requiredPrefix)) {
    throw new Error('FORBIDDEN_UPSTREAM_PATH');
  }
  return resolved.toString();
}

export async function fetchWithJar(
  session: SessionState,
  targetUrl: string,
  options: RequestInit = {},
  maxRedirects = 12,
  expectedEpoch = session.authEpoch
): Promise<{ response: Response; finalUrl: string; text: string }> {
  let currentUrl = targetUrl;
  let method = options.method || 'GET';
  let body = typeof options.body === 'string' ? options.body : undefined;
  const extraHeaders = { ...((options.headers as Record<string, string>) || {}) };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (session.authEpoch !== expectedEpoch) {
      throw new Error('SESSION_REVOKED');
    }

    const parsedCurrent = new URL(currentUrl);
    if (!isAllowedRedirectUrl(session, parsedCurrent)) {
      throw new Error('FORBIDDEN_REDIRECT_HOST');
    }
    const cookieHeader = getCookieHeader(session, currentUrl);
    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,ja;q=0.7',
      ...extraHeaders,
    };
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const signal = AbortSignal.any([
      session.abortController.signal,
      AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ]);

    const response = await safeFetch(currentUrl, {
      method,
      headers,
      body,
      signal,
    });

    storeCookiesFromResponse(session, currentUrl, response, expectedEpoch);

    const status = response.status;
    const location = response.headers.get('location');
    if (location && [301, 302, 303, 307, 308].includes(status)) {
      await response.body?.cancel().catch(() => {});
      const nextParsed = new URL(location, currentUrl);
      // Block HTTPS -> HTTP protocol downgrades and unallowlisted redirect origins
      if (parsedCurrent.protocol === 'https:' && nextParsed.protocol !== 'https:') {
        throw new Error('BLOCKED_HTTPS_DOWNGRADE');
      }
      if (!isAllowedRedirectUrl(session, nextParsed)) {
        throw new Error('FORBIDDEN_REDIRECT_HOST');
      }

      const crossedOrigin = nextParsed.origin !== parsedCurrent.origin;
      if (crossedOrigin) {
        delete extraHeaders.Origin;
        delete extraHeaders.Referer;
        delete extraHeaders['Sec-Fetch-Site'];
      }
      if (status === 301 || status === 302 || status === 303 || crossedOrigin) {
        method = 'GET';
        body = undefined;
        delete extraHeaders['Content-Type'];
      }
      currentUrl = nextParsed.toString();
      continue;
    }

    const text = await readResponseTextWithLimit(response, MAX_HTML_BYTES);
    return { response, finalUrl: currentUrl, text };
  }

  throw new Error('Too many redirects while contacting the upstream NET server.');
}

function isLoginGatewayUrl(url: string): boolean {
  return url.includes('common_auth/login');
}

function isAuthErrorPage(url: string, text: string): boolean {
  return (
    isLoginGatewayUrl(url) ||
    text.includes('ERROR CODE：100001') ||
    text.includes('ERROR CODE:100001') ||
    text.includes('Please login again')
  );
}

function isGenericErrorPage(url: string, text: string): boolean {
  return (
    url.includes('/maimai-mobile/error/') ||
    text.includes('ERROR CODE：') ||
    text.includes('ERROR CODE:')
  );
}

async function handleAimeSelectionIfNeeded(
  session: SessionState,
  origin: string,
  res: { finalUrl: string; text: string },
  expectedEpoch: number
): Promise<{ ok: boolean; error?: string; aimeCards?: Array<{ idx: string; name: string }>; homeHtml?: string }> {
  let current = res;
  let cards: Array<{ idx: string; name: string }> | undefined;

  if (current.finalUrl.includes('/aimeList/')) {
    const $ = cheerio.load(current.text);
    const parsedCards: Array<{ idx: string; name: string }> = [];

    $('button[type="submit"], a[href*="aimeList/submit"]').each((i, el) => {
      const $el = $(el);
      const href = $el.attr('href') || '';
      const hrefMatch = href.match(/idx=(\d+)/);
      const formIdx = $el.closest('form').find('input[name="idx"]').attr('value');
      const idx = hrefMatch?.[1] ?? formIdx;
      if (idx !== undefined && !parsedCards.some((c) => c.idx === idx)) {
        const name = $el.closest('form, .see_through_block').find('.name_block').text().trim() || `Aime Card #${i + 1}`;
        parsedCards.push({ idx, name });
      }
    });

    if (parsedCards.length === 0) {
      const idxMatches = [...current.text.matchAll(/name="idx"\s+value="(\d+)"/g)];
      idxMatches.forEach((m, i) => {
        parsedCards.push({ idx: m[1], name: `Aime Card #${i + 1}` });
      });
    }

    cards = parsedCards;
    if (session.authEpoch === expectedEpoch) {
      session.aimeCards = parsedCards;
    }
    const firstIdx = parsedCards[0]?.idx ?? '0';

    current = await fetchWithJar(
      session,
      `${origin}/maimai-mobile/aimeList/submit/?idx=${encodeURIComponent(firstIdx)}`,
      { headers: { Referer: `${origin}/maimai-mobile/aimeList/` } },
      12,
      expectedEpoch
    );
  }

  const homeRes = current.finalUrl.includes('/maimai-mobile/home')
    ? current
    : await fetchWithJar(
        session,
        `${origin}/maimai-mobile/home/`,
        { headers: { Referer: `${origin}/maimai-mobile/` } },
        12,
        expectedEpoch
      );

  if (isAuthErrorPage(homeRes.finalUrl, homeRes.text) || isGenericErrorPage(homeRes.finalUrl, homeRes.text)) {
    return {
      ok: false,
      error: 'Signed into SEGA ID, but no active player profile was returned on this server.',
    };
  }

  recordDiscoveredLinks(session, homeRes.text, expectedEpoch);
  return { ok: true, aimeCards: cards, homeHtml: homeRes.text };
}

async function attemptLoginOnServer(
  session: SessionState,
  serverId: Exclude<ServerId, 'demo'>,
  sid: string,
  password: string,
  retention: boolean,
  expectedEpoch: number
): Promise<{
  ok: boolean;
  error?: string;
  aimeCards?: Array<{ idx: string; name: string }>;
  homeHtml?: string;
}> {
  const def = resolveServerDefinition(serverId, session.customOrigin);
  const origin = def.origin;
  const host = new URL(origin).hostname.toLowerCase();

  session.cookies.delete(host);
  session.cookies.delete('lng-tgk-aime-gw.am-all.net');
  session.cookies.delete('am-all.net');

  const entryRes = await fetchWithJar(session, `${origin}/maimai-mobile/`, {}, 12, expectedEpoch);

  if (!isLoginGatewayUrl(entryRes.finalUrl) && entryRes.finalUrl.includes('/maimai-mobile/')) {
    return handleAimeSelectionIfNeeded(session, origin, entryRes, expectedEpoch);
  }

  const $ = cheerio.load(entryRes.text);
  const form = $('#sidForm').length ? $('#sidForm') : $('form[action*="/common_auth/login/sid"]').first();
  const actionPath = form.attr('action') || '/common_auth/login/sid';
  const postUrlObj = new URL(actionPath, entryRes.finalUrl || AUTH_ORIGIN);

  // Enforce that SEGA ID credentials are ONLY submitted to SEGA's AUTH_ORIGIN (or explicitly chosen custom origin)
  const allowedLoginOrigins = new Set([AUTH_ORIGIN, ...(serverId === 'custom' ? [origin] : [])]);
  if (!allowedLoginOrigins.has(postUrlObj.origin)) {
    return {
      ok: false,
      error: 'Blocked unexpected login form destination origin.',
    };
  }
  const postUrl = postUrlObj.toString();

  const payload = new URLSearchParams();
  form.find('input[type="hidden"]').each((_, inp) => {
    const k = $(inp).attr('name');
    const v = $(inp).attr('value') ?? '';
    if (k) payload.set(k, v);
  });
  payload.set('sid', sid.trim());
  payload.set('password', password);
  payload.set('retention', retention ? '1' : '');

  const loginRes = await fetchWithJar(
    session,
    postUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: entryRes.finalUrl,
        Origin: postUrlObj.origin,
      },
      body: payload.toString(),
    },
    12,
    expectedEpoch
  );

  if (isLoginGatewayUrl(loginRes.finalUrl)) {
    const $err = cheerio.load(loginRes.text);
    const errText =
      $err('.c-form__error, .error, .c-alert, [class*="error"]')
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() ||
      'SEGA ID login was rejected. Verify your SEGA ID & password (or use Session Cookie Sync if SNS-linked).';
    return { ok: false, error: errText };
  }

  return handleAimeSelectionIfNeeded(session, origin, loginRes, expectedEpoch);
}

export async function loginWithSegaId(
  session: SessionState,
  sid: string,
  password: string,
  retention = true
): Promise<{
  ok: boolean;
  error?: string;
  serverId?: ServerId;
  switchedServer?: boolean;
  aimeCards?: Array<{ idx: string; name: string }>;
  homeHtml?: string;
}> {
  return enqueueSessionTask(session, async (epoch) => {
    const startServer: Exclude<ServerId, 'demo'> =
      session.serverId === 'demo' ? 'intl' : session.serverId;

    // Never auto-failover SEGA credentials to a customOrigin; only official built-in portals (intl / jp)
    const candidates: Array<Exclude<ServerId, 'demo'>> = [startServer];
    if (session.autoSwitch && startServer !== 'custom') {
      const probed = await probeAllServers('');
      for (const s of probed) {
        if ((s.id === 'intl' || s.id === 'jp') && s.id !== startServer && s.origin && s.health === 'online') {
          candidates.push(s.id);
        }
      }
    }

    let lastError = 'SEGA ID login failed.';
    for (const candidate of candidates) {
      if (session.authEpoch !== epoch) {
        return { ok: false, error: 'Session was logged out during sign-in.' };
      }
      try {
        const result = await attemptLoginOnServer(session, candidate, sid, password, retention, epoch);
        if (session.authEpoch !== epoch) {
          return { ok: false, error: 'Session was logged out during sign-in.' };
        }
        if (result.ok) {
          const switched = candidate !== session.serverId;
          session.pageCache.clear();
          session.serverId = candidate;
          session.authenticated = true;
          session.mode = 'live';
          session.connectedAt = new Date().toISOString();
          session.lastError = undefined;
          if (switched) {
            session.lastSwitchReason = `Auto-switched to ${resolveServerDefinition(candidate, session.customOrigin).name} during sign-in`;
          }
          return {
            ...result,
            serverId: candidate,
            switchedServer: switched,
          };
        }
        lastError = result.error || lastError;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error';
      }
    }

    if (session.authEpoch === epoch) {
      session.lastError = lastError;
    }
    return { ok: false, error: lastError };
  });
}

function parseRawCookieString(rawCookieString: string): Map<string, CookieRecord> {
  const jar = new Map<string, CookieRecord>();
  const cleaned = rawCookieString.slice(0, MAX_RAW_COOKIE_STRING_LEN).replace(/^cookie\s*:\s*/i, '').trim();
  const pairs = cleaned.split(/[;\n]+/);
  for (const pair of pairs) {
    if (jar.size >= MAX_COOKIES_PER_DOMAIN) break;
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = trimmed.slice(0, eqIdx).trim();
    const v = trimmed.slice(eqIdx + 1).trim();
    if (k && v && SAFE_COOKIE_NAME_RE.test(k) && !UNSAFE_HEADER_CHARS_RE.test(v)) {
      jar.set(makeCookieKey('/', true, k), { name: k, value: v, secure: true, path: '/', hostOnly: true });
    }
  }
  return jar;
}

export async function connectWithCookies(
  session: SessionState,
  rawCookieString: string
): Promise<{
  ok: boolean;
  error?: string;
  serverId?: ServerId;
  switchedServer?: boolean;
  homeHtml?: string;
}> {
  return enqueueSessionTask(session, async (epoch) => {
    const parsedJar = parseRawCookieString(rawCookieString);
    if (parsedJar.size === 0) {
      return { ok: false, error: 'No valid cookie key=value pairs were found.' };
    }

    const startServer: Exclude<ServerId, 'demo'> =
      session.serverId === 'demo' ? 'intl' : session.serverId;
    const candidates: Array<Exclude<ServerId, 'demo'>> = [startServer];
    // Never auto-replay pasted SEGA cookies to customOrigin
    if (session.autoSwitch && startServer !== 'custom') {
      const probed = await probeAllServers('');
      for (const s of probed) {
        if ((s.id === 'intl' || s.id === 'jp') && s.id !== startServer && s.origin && s.health === 'online') {
          candidates.push(s.id);
        }
      }
    }

    let lastError =
      'Those session cookies were rejected or expired. Copy the full Cookie header (including `_t`, `userId`, and `clal`) while signed into the official NET portal.';

    for (const candidate of candidates) {
      if (session.authEpoch !== epoch) {
        return { ok: false, error: 'Session was logged out during cookie verification.' };
      }
      const def = resolveServerDefinition(candidate, session.customOrigin);
      const host = new URL(def.origin).hostname.toLowerCase();

      session.cookies.clear();
      session.cookies.set(host, new Map(parsedJar));
      const clalKey = makeCookieKey('/', true, 'clal');
      if (parsedJar.has(clalKey)) {
        session.cookies.set(
          'lng-tgk-aime-gw.am-all.net',
          new Map([[clalKey, { ...parsedJar.get(clalKey)!, secure: true, path: '/', hostOnly: true }]])
        );
      }

      try {
        const res = await fetchWithJar(
          session,
          `${def.origin}/maimai-mobile/home/`,
          { headers: { Referer: `${def.origin}/maimai-mobile/` } },
          12,
          epoch
        );
        const verified = await handleAimeSelectionIfNeeded(session, def.origin, res, epoch);
        if (session.authEpoch !== epoch) {
          return { ok: false, error: 'Session was logged out during cookie verification.' };
        }
        if (verified.ok) {
          const switched = candidate !== session.serverId;
          session.pageCache.clear();
          session.serverId = candidate;
          session.authenticated = true;
          session.mode = 'live';
          session.connectedAt = new Date().toISOString();
          session.lastError = undefined;
          if (switched) {
            session.lastSwitchReason = `Auto-detected matching server ${def.name} from your session cookies`;
          }
          return {
            ok: true,
            serverId: candidate,
            switchedServer: switched,
            homeHtml: verified.homeHtml,
          };
        }
        lastError = verified.error || lastError;
      } catch (err) {
        lastError = err instanceof Error ? err.message : lastError;
      }
    }

    if (session.authEpoch === epoch) {
      session.cookies.clear();
      session.lastError = lastError;
    }
    return { ok: false, error: lastError };
  });
}

async function trySilentReauth(session: SessionState, expectedEpoch: number): Promise<boolean> {
  const def = getActiveServerDef(session);
  if (def.id === 'demo') return false;

  try {
    // Attempt 1: follow /maimai-mobile/ redirect chain (works when portal issues a 302 to am-all.net)
    const reauthRes = await fetchWithJar(session, `${def.origin}/maimai-mobile/`, {}, 12, expectedEpoch);
    if (session.authEpoch !== expectedEpoch) return false;
    if (!isLoginGatewayUrl(reauthRes.finalUrl) && !isAuthErrorPage(reauthRes.finalUrl, reauthRes.text)) {
      const verified = await handleAimeSelectionIfNeeded(session, def.origin, reauthRes, expectedEpoch);
      if (verified.ok) return true;
    }

    // Attempt 2: directly hit SEGA's auth gateway so the long-lived `clal` cookie on am-all.net can mint a fresh session
    const gwUrl = `${AUTH_ORIGIN}/common_auth/login?site_id=${encodeURIComponent(def.siteId)}&redirect_url=${encodeURIComponent(
      `${def.origin}/maimai-mobile/`
    )}&back_url=${encodeURIComponent(def.backUrl)}`;
    const gwRes = await fetchWithJar(session, gwUrl, {}, 12, expectedEpoch);
    if (session.authEpoch !== expectedEpoch) return false;
    if (!isLoginGatewayUrl(gwRes.finalUrl) && !isAuthErrorPage(gwRes.finalUrl, gwRes.text)) {
      const verified = await handleAimeSelectionIfNeeded(session, def.origin, gwRes, expectedEpoch);
      if (verified.ok) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function setBoundedPageCache(session: SessionState, key: string, html: string): void {
  if (session.ephemeralDemo) return;
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > MAX_PAGE_CACHE_BYTES / 2) return;
  const now = Date.now();
  for (const [k, v] of session.pageCache.entries()) {
    if (now - v.fetchedAt > PAGE_CACHE_TTL_MS) {
      session.pageCache.delete(k);
      session.pageCacheBytes = Math.max(0, session.pageCacheBytes - v.bytes);
    }
  }
  const existing = session.pageCache.get(key);
  if (existing) {
    session.pageCacheBytes = Math.max(0, session.pageCacheBytes - existing.bytes);
    session.pageCache.delete(key);
  }
  while (
    session.pageCache.size >= MAX_PAGE_CACHE_ENTRIES ||
    session.pageCacheBytes + bytes > MAX_PAGE_CACHE_BYTES
  ) {
    const oldestKey = session.pageCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = session.pageCache.get(oldestKey);
    session.pageCache.delete(oldestKey);
    if (oldest) {
      session.pageCacheBytes = Math.max(0, session.pageCacheBytes - oldest.bytes);
    }
  }
  session.pageCache.set(key, { html, bytes, fetchedAt: now });
  session.pageCacheBytes += bytes;
}

export async function fetchMaimaiPage(
  session: SessionState,
  rawPath: string,
  opts: { optional?: boolean; bypassCache?: boolean } = {}
): Promise<string> {
  if (!session.authenticated || session.mode !== 'live' || session.serverId === 'demo') {
    throw new Error('NOT_AUTHENTICATED');
  }

  const def = getActiveServerDef(session);
  const safeUrl = resolveSameOriginMaimaiUrl(def.origin, rawPath);
  const cacheKey = `${def.origin}${new URL(safeUrl).pathname}${new URL(safeUrl).search}`;

  if (!opts.bypassCache) {
    const cached = session.pageCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < PAGE_CACHE_TTL_MS) {
      return cached.html;
    }
  }

  return enqueueSessionTask(session, async (epoch) => {
    if (!session.authenticated || session.mode !== 'live' || session.authEpoch !== epoch) {
      throw new Error('NOT_AUTHENTICATED');
    }

    const activeDef = getActiveServerDef(session);
    const origin = activeDef.origin;
    const url = resolveSameOriginMaimaiUrl(origin, rawPath);

    let res = await fetchWithJar(
      session,
      url,
      {
        headers: {
          Referer: session.lastVisitedUrl || `${origin}/maimai-mobile/home/`,
          'Sec-Fetch-Site': 'same-origin',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Dest': 'document',
          'Upgrade-Insecure-Requests': '1',
        },
      },
      12,
      epoch
    );

    if (isAuthErrorPage(res.finalUrl, res.text)) {
      const recovered = await trySilentReauth(session, epoch);
      if (recovered && session.authEpoch === epoch) {
        res = await fetchWithJar(
          session,
          url,
          { headers: { Referer: `${origin}/maimai-mobile/home/` } },
          12,
          epoch
        );
      }
    }

    if (session.authEpoch !== epoch) {
      throw new Error('SESSION_REVOKED');
    }

    if (isAuthErrorPage(res.finalUrl, res.text)) {
      if (!opts.optional) {
        session.authenticated = false;
        session.mode = 'demo';
        session.lastError = 'SESSION_EXPIRED';
      }
      throw new Error('SESSION_EXPIRED');
    }

    if (isGenericErrorPage(res.finalUrl, res.text)) {
      throw new Error('PAGE_UNAVAILABLE');
    }

    session.lastVisitedUrl = res.finalUrl;
    setBoundedPageCache(session, cacheKey, res.text);
    recordDiscoveredLinks(session, res.text, epoch);
    return res.text;
  });
}

export async function fetchFirstAvailableMaimaiPage(
  session: SessionState,
  paths: string[]
): Promise<{ path: string; html: string } | null> {
  for (const p of paths) {
    try {
      const html = await fetchMaimaiPage(session, p, { optional: true });
      if (html) {
        return { path: p, html };
      }
    } catch (err) {
      if (err instanceof Error && (err.message === 'NOT_AUTHENTICATED' || err.message === 'SESSION_REVOKED')) {
        throw err;
      }
    }
  }
  return null;
}

export async function postMaimaiForm(
  session: SessionState,
  targetPath: string,
  fields: Record<string, string>,
  refererPath = '/maimai-mobile/home/',
  requiredActionPrefix = '/maimai-mobile/'
): Promise<{ finalUrl: string; text: string }> {
  if (!session.authenticated || session.mode !== 'live' || session.serverId === 'demo') {
    throw new Error('NOT_AUTHENTICATED');
  }

  return enqueueSessionTask(session, async (epoch) => {
    if (!session.authenticated || session.mode !== 'live' || session.authEpoch !== epoch) {
      throw new Error('NOT_AUTHENTICATED');
    }

    const def = getActiveServerDef(session);
    const origin = def.origin;
    // Enforce same-origin + endpoint-scoped prefix (blocks cross-endpoint POST confusion & SSRF)
    const url = resolveSameOriginMaimaiUrl(origin, targetPath, requiredActionPrefix);
    const referer = resolveSameOriginMaimaiUrl(origin, refererPath);

    const body = new URLSearchParams(fields).toString();
    const res = await fetchWithJar(
      session,
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: referer,
          Origin: origin,
        },
        body,
      },
      12,
      epoch
    );

    if (session.authEpoch !== epoch) {
      throw new Error('SESSION_REVOKED');
    }

    if (isAuthErrorPage(res.finalUrl, res.text)) {
      session.authenticated = false;
      session.mode = 'demo';
      throw new Error('SESSION_EXPIRED');
    }

    if (isGenericErrorPage(res.finalUrl, res.text)) {
      throw new Error('Action rejected by the upstream NET server (page error).');
    }

    return { finalUrl: res.finalUrl, text: res.text };
  });
}

function detectRasterImageMagic(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF87a / GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  // AVIF: ....ftypavif / ....ftypavis
  if (
    buf.toString('ascii', 4, 8) === 'ftyp' &&
    (buf.toString('ascii', 8, 12) === 'avif' || buf.toString('ascii', 8, 12) === 'avis')
  ) {
    return 'image/avif';
  }
  return null;
}

export function isPrivatePhotoAssetUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const p = parsed.pathname.toLowerCase();
    return (
      p.startsWith('/maimai-mobile/playerdata/photo/') ||
      p.startsWith('/maimai-mobile/record/photo/') ||
      p.includes('/photo/')
    );
  } catch {
    return true;
  }
}

function normalizeCacheablePublicAssetUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port !== '' && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase();
    if (!PUBLIC_CACHEABLE_ASSET_HOSTS.has(host)) return null;
    if (isPrivatePhotoAssetUrl(parsed.toString())) return null;
    if (host !== 'dp4p6x0xfi5o9.cloudfront.net') {
      const okPath = SAFE_ASSET_MEDIA_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix));
      if (!okPath) return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getCachedPublicAsset(
  rawUrl: string
): { buffer: Buffer; contentType: string } | null {
  const key = normalizeCacheablePublicAssetUrl(rawUrl);
  if (!key) return null;
  const entry = publicAssetCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    publicAssetCache.delete(key);
    publicAssetCacheBytes = Math.max(0, publicAssetCacheBytes - entry.buffer.length);
    return null;
  }
  // Refresh LRU order
  publicAssetCache.delete(key);
  publicAssetCache.set(key, entry);
  return { buffer: entry.buffer, contentType: entry.contentType };
}

function setCachedPublicAsset(key: string, buffer: Buffer, contentType: string): void {
  if (buffer.length > PUBLIC_ASSET_MAX_ENTRY_BYTES) return;
  const existing = publicAssetCache.get(key);
  if (existing) {
    publicAssetCache.delete(key);
    publicAssetCacheBytes = Math.max(0, publicAssetCacheBytes - existing.buffer.length);
  }
  const now = Date.now();
  while (
    publicAssetCache.size > 0 &&
    (publicAssetCache.size >= PUBLIC_ASSET_CACHE_MAX_ENTRIES ||
      publicAssetCacheBytes + buffer.length > PUBLIC_ASSET_CACHE_MAX_BYTES)
  ) {
    const oldestKey = publicAssetCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = publicAssetCache.get(oldestKey);
    publicAssetCache.delete(oldestKey);
    if (oldest) {
      publicAssetCacheBytes = Math.max(0, publicAssetCacheBytes - oldest.buffer.length);
    }
  }
  publicAssetCache.set(key, {
    buffer,
    contentType,
    expiresAt: now + PUBLIC_ASSET_CACHE_TTL_MS,
  });
  publicAssetCacheBytes += buffer.length;
}

async function acquireAssetSlot(signal?: AbortSignal): Promise<() => void> {
  const makeRelease = (): (() => void) => {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = assetWaitQueue.shift();
      if (next) {
        // Hand the occupied slot directly to the next waiter to prevent concurrency races
        next();
      } else {
        activeAssetFetches = Math.max(0, activeAssetFetches - 1);
      }
    };
  };

  if (activeAssetFetches < MAX_CONCURRENT_ASSETS) {
    activeAssetFetches += 1;
    return makeRelease();
  }
  if (assetWaitQueue.length >= MAX_QUEUED_ASSETS) {
    throw new Error('ASSET_CONCURRENCY_LIMIT');
  }

  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('ASSET_ABORTED'));
      return;
    }
    const timer = setTimeout(() => {
      const idx = assetWaitQueue.indexOf(wake);
      if (idx >= 0) assetWaitQueue.splice(idx, 1);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('ASSET_CONCURRENCY_LIMIT'));
    }, ASSET_QUEUE_WAIT_MS);
    const wake = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    const onAbort = () => {
      clearTimeout(timer);
      const idx = assetWaitQueue.indexOf(wake);
      if (idx >= 0) assetWaitQueue.splice(idx, 1);
      reject(new Error('ASSET_ABORTED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    assetWaitQueue.push(wake);
  });

  return makeRelease();
}

export async function fetchAllowedAsset(
  session: SessionState,
  rawUrl: string,
  reqSignal?: AbortSignal
): Promise<{ buffer: Buffer; contentType: string; usedCookies: boolean }> {
  const startEpoch = session.authEpoch;
  const allowedHosts = new Set([
    'maimaidx-eng.com',
    'maimaidx.jp',
    'dp4p6x0xfi5o9.cloudfront.net',
  ]);
  if (session.serverId === 'custom' && session.customOrigin) {
    try {
      allowedHosts.add(new URL(session.customOrigin).hostname.toLowerCase());
    } catch {
      // ignore
    }
  }

  const validateAssetUrl = (candidateUrl: string): URL => {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'https:') throw new Error('FORBIDDEN_ASSET_PROTOCOL');
    if (parsed.username || parsed.password) throw new Error('FORBIDDEN_ASSET_CREDENTIALS');
    if (parsed.port !== '' && parsed.port !== '443') {
      throw new Error('FORBIDDEN_ASSET_PORT');
    }
    const host = parsed.hostname.toLowerCase();
    if (!allowedHosts.has(host)) {
      throw new Error('FORBIDDEN_ASSET_HOST');
    }
    // On SEGA/custom portal hosts, restrict asset proxy strictly to known media/photo paths
    // (blocks authenticated GET CSRF against state-changing portal endpoints like /aimeList/submit/)
    if (host !== 'dp4p6x0xfi5o9.cloudfront.net') {
      const okPath = SAFE_ASSET_MEDIA_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix));
      if (!okPath) {
        throw new Error('FORBIDDEN_ASSET_PATH');
      }
    }
    return parsed;
  };

  const initialParsed = validateAssetUrl(rawUrl);
  const normalizedUrl = initialParsed.toString();
  const isPrivatePhoto = isPrivatePhotoAssetUrl(normalizedUrl);
  const publicCacheKey = normalizeCacheablePublicAssetUrl(normalizedUrl);

  if (publicCacheKey) {
    const cached = getCachedPublicAsset(publicCacheKey);
    if (cached) {
      return { buffer: cached.buffer, contentType: cached.contentType, usedCookies: false };
    }
    const inflight = inflightPublicAssets.get(publicCacheKey);
    if (inflight) {
      return inflight;
    }
  }

  const def = getActiveServerDef(session);
  const referer =
    def.id !== 'demo' ? `${def.origin}/maimai-mobile/home/` : 'https://maimaidx-eng.com/maimai-mobile/home/';

  const runFetchAttempt = async (
    allowCookies: boolean,
    callerSignal?: AbortSignal
  ): Promise<{ buffer: Buffer; contentType: string; usedCookies: boolean }> => {
    const release = await acquireAssetSlot(callerSignal);
    try {
      let currentUrl = normalizedUrl;
      let usedCookies = false;

      for (let hop = 0; hop <= 4; hop++) {
        if (allowCookies && session.authEpoch !== startEpoch) throw new Error('SESSION_REVOKED');
        const parsed = validateAssetUrl(currentUrl);
        const isCdn = parsed.hostname.toLowerCase() === 'dp4p6x0xfi5o9.cloudfront.net';
        const isActivePortalOrigin = def.id !== 'demo' && parsed.origin === def.origin;
        const cookieHeader =
          allowCookies && !isCdn && isActivePortalOrigin && session.authenticated && session.mode === 'live'
            ? getCookieHeader(session, currentUrl)
            : '';
        if (cookieHeader) usedCookies = true;

        const signals: AbortSignal[] = [AbortSignal.timeout(ASSET_TIMEOUT_MS)];
        if (allowCookies && !session.ephemeralDemo) {
          signals.push(session.abortController.signal);
        }
        if (callerSignal) {
          signals.push(callerSignal);
        }
        const signal = signals.length === 1 ? signals[0] : AbortSignal.any(signals);

        const res = await safeFetch(currentUrl, {
          method: 'GET',
          signal,
          headers: {
            'User-Agent': USER_AGENT,
            ...(isCdn ? {} : { Referer: referer }),
            ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          },
        });

        const loc = res.headers.get('location');
        if (loc && [301, 302, 303, 307, 308].includes(res.status)) {
          await res.body?.cancel().catch(() => {});
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }

        if (!res.ok) {
          await res.body?.cancel().catch(() => {});
          throw new Error(`ASSET_HTTP_${res.status}`);
        }

        const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!ALLOWED_IMAGE_MIME.has(rawMime)) {
          await res.body?.cancel().catch(() => {});
          throw new Error('FORBIDDEN_ASSET_MIME');
        }

        const buffer = await readResponseBufferWithLimit(res, MAX_ASSET_BYTES);
        if (allowCookies && session.authEpoch !== startEpoch) throw new Error('SESSION_REVOKED');

        const magicMime = detectRasterImageMagic(buffer);
        if (!magicMime) {
          throw new Error('FORBIDDEN_ASSET_MAGIC');
        }

        return {
          buffer,
          contentType: magicMime,
          usedCookies,
        };
      }

      throw new Error('TOO_MANY_ASSET_REDIRECTS');
    } finally {
      release();
    }
  };

  // Private cabinet photos always fetch with session cookies and never enter the shared public LRU cache
  if (isPrivatePhoto) {
    return runFetchAttempt(true, reqSignal);
  }

  // Public static artwork: fetch cookieless first (shared & deduplicated), falling back to session cookies only if upstream requires auth
  const executePublicFetch = async (): Promise<{
    buffer: Buffer;
    contentType: string;
    usedCookies: boolean;
  }> => {
    try {
      const result = await runFetchAttempt(false);
      if (publicCacheKey && !result.usedCookies) {
        setCachedPublicAsset(publicCacheKey, result.buffer, result.contentType);
      }
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const maybeAuthRequired =
        msg === 'ASSET_HTTP_401' ||
        msg === 'ASSET_HTTP_403' ||
        msg === 'FORBIDDEN_ASSET_MIME' ||
        msg === 'FORBIDDEN_ASSET_HOST';
      if (maybeAuthRequired && session.authenticated && session.mode === 'live') {
        return runFetchAttempt(true, reqSignal);
      }
      throw err;
    }
  };

  if (!publicCacheKey) {
    return executePublicFetch();
  }

  const sharedPromise = executePublicFetch().finally(() => {
    inflightPublicAssets.delete(publicCacheKey);
  });
  inflightPublicAssets.set(publicCacheKey, sharedPromise);
  return sharedPromise;
}
