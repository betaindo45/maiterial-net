import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import {
  assertSafeOutboundUrl,
  normalizeCustomOrigin,
  probeAllServers,
  readResponseBufferWithLimit,
  readResponseTextWithLimit,
  resolveServerDefinition,
} from './servers.js';
import type { ServerId } from '../src/types/maimai.js';

const AUTH_ORIGIN = 'https://lng-tgk-aime-gw.am-all.net';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface CookieRecord {
  value: string;
  secure: boolean;
  path: string;
  hostOnly: boolean;
}

export interface SessionState {
  id: string;
  createdAt: number;
  lastAccessAt: number;
  authEpoch: number;
  abortController: AbortController;
  serverId: ServerId;
  customOrigin: string;
  autoSwitch: boolean;
  lastSwitchReason?: string;
  cookies: Map<string, Map<string, CookieRecord>>; // normalized lowercase domain -> (cookieName -> CookieRecord)
  authenticated: boolean;
  mode: 'live' | 'demo';
  playerName?: string;
  connectedAt?: string;
  aimeCards?: Array<{ idx: string; name: string }>;
  lastError?: string;
  discoveredPaths: Set<string>;
  pageCache: Map<string, { html: string; fetchedAt: number }>;
  lastVisitedUrl: string;
  queue: Promise<unknown>;
  lastRequestAt: number;
}

const PAGE_CACHE_TTL_MS = 1000 * 60 * 5;
const HUMAN_PACE_MS = 350;
const SESSION_IDLE_TTL_MS = 1000 * 60 * 60 * 24; // 24h idle TTL
const SESSION_ABS_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7d absolute TTL
const MAX_SESSIONS = 200;
const MAX_PAGE_CACHE_ENTRIES = 60;
const MAX_DISCOVERED_PATHS = 200;
const FETCH_TIMEOUT_MS = 15_000;
const ASSET_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_ASSET_BYTES = 8 * 1024 * 1024;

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

const sessions = new Map<string, SessionState>();
const onSessionDestroyedListeners: Array<(sessionId: string) => void> = [];

export function onSessionDestroyed(listener: (sessionId: string) => void): void {
  onSessionDestroyedListeners.push(listener);
}

function isSessionExpired(session: SessionState, now = Date.now()): boolean {
  return (
    now - session.lastAccessAt > SESSION_IDLE_TTL_MS ||
    now - session.createdAt > SESSION_ABS_TTL_MS
  );
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [id, sess] of sessions.entries()) {
    if (isSessionExpired(sess, now)) {
      sessions.delete(id);
      for (const fn of onSessionDestroyedListeners) fn(id);
    }
  }
  while (sessions.size >= MAX_SESSIONS) {
    let oldestId: string | null = null;
    let oldestTime = Infinity;
    for (const [id, sess] of sessions.entries()) {
      if (sess.lastAccessAt < oldestTime) {
        oldestTime = sess.lastAccessAt;
        oldestId = id;
      }
    }
    if (!oldestId) break;
    sessions.delete(oldestId);
    for (const fn of onSessionDestroyedListeners) fn(oldestId);
  }
}

// Strict server-issued session lookup: never adopt unknown caller-supplied session IDs (prevents session fixation)
export function getOrCreateSession(sessionId?: unknown): SessionState {
  const now = Date.now();
  if (typeof sessionId === 'string' && /^[a-f0-9]{48}$/.test(sessionId)) {
    const existing = sessions.get(sessionId);
    if (existing && !isSessionExpired(existing, now)) {
      existing.lastAccessAt = now;
      return existing;
    }
    if (existing) {
      sessions.delete(sessionId);
      for (const fn of onSessionDestroyedListeners) fn(sessionId);
    }
  }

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
    lastVisitedUrl: 'https://maimaidx-eng.com/maimai-mobile/home/',
    queue: Promise.resolve(),
    lastRequestAt: 0,
  };
  sessions.set(id, session);
  return session;
}

// Rotate session ID on privilege escalation (login / cookie sync)
export function rotateSessionId(session: SessionState): SessionState {
  const oldId = session.id;
  const newId = crypto.randomBytes(24).toString('hex');
  sessions.delete(oldId);
  session.id = newId;
  session.lastAccessAt = Date.now();
  sessions.set(newId, session);
  return session;
}

export function getActiveServerDef(session: SessionState) {
  return resolveServerDefinition(session.serverId, session.customOrigin);
}

export function clearSessionAuth(session: SessionState): void {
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
  session.customOrigin = '';
  session.serverId = 'intl';
}

export function destroySession(session: SessionState): void {
  const oldId = session.id;
  clearSessionAuth(session);
  sessions.delete(oldId);
  for (const fn of onSessionDestroyedListeners) fn(oldId);
}

export function invalidateSessionCache(session: SessionState, pathPrefix?: string): void {
  if (!pathPrefix) {
    session.pageCache.clear();
    return;
  }
  for (const key of session.pageCache.keys()) {
    if (key.startsWith(pathPrefix)) {
      session.pageCache.delete(key);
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
  const prevOrigin = session.customOrigin;
  if (nextServerId === 'custom') {
    if (customOrigin !== undefined) {
      session.customOrigin = normalizeCustomOrigin(customOrigin);
    }
  } else {
    // Clear persisted customOrigin when switching back to built-in servers
    session.customOrigin = '';
  }

  if (autoSwitch !== undefined) {
    session.autoSwitch = Boolean(autoSwitch);
  }

  const changedServer = session.serverId !== nextServerId || prevOrigin !== session.customOrigin;
  session.serverId = nextServerId;
  if (reason) session.lastSwitchReason = reason;

  if (changedServer) {
    session.pageCache.clear();
    session.discoveredPaths.clear();
  }

  if (nextServerId === 'demo') {
    session.authEpoch += 1;
    session.authenticated = false;
    session.mode = 'demo';
    session.cookies.clear();
    session.playerName = undefined;
  } else if (changedServer) {
    // Switching live server or changing customOrigin always requires fresh auth verification
    session.authenticated = false;
    session.mode = 'demo';
    session.playerName = undefined;
  }
}

function enqueueSessionTask<T>(session: SessionState, task: (epoch: number) => Promise<T>): Promise<T> {
  const scheduledEpoch = session.authEpoch;
  const run = async (): Promise<T> => {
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
  if (!d || !h || isPublicSuffixDomain(d)) return false;
  return h === d || h.endsWith(`.${d}`);
}

function storeCookiesFromResponse(
  session: SessionState,
  url: string,
  response: Response,
  expectedEpoch: number
): void {
  if (session.authEpoch !== expectedEpoch) return;
  const parsedUrl = new URL(url);
  const defaultHost = parsedUrl.hostname.toLowerCase();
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

    let domain = defaultHost;
    let hostOnly = true;
    let cookiePath = '/';
    let secure = false;
    let expired = false;
    let domainRejected = false;

    for (const attr of segments.slice(1)) {
      const lower = attr.toLowerCase();
      if (lower.startsWith('domain=')) {
        const d = attr.slice(7).trim().replace(/^\./, '').toLowerCase();
        if (d) {
          if (!isValidCookieDomainForHost(d, defaultHost)) {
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
      } else if (lower === 'max-age=0' || lower.startsWith('max-age=-')) {
        expired = true;
      } else if (lower.startsWith('expires=')) {
        const expDate = Date.parse(attr.slice(8).trim());
        if (!Number.isNaN(expDate) && expDate < Date.now()) {
          expired = true;
        }
      }
    }

    if (domainRejected) continue;

    if (!session.cookies.has(domain)) {
      session.cookies.set(domain, new Map());
    }
    const jar = session.cookies.get(domain)!;
    if (val === '' || expired) {
      jar.delete(name);
    } else {
      jar.set(name, { value: val, secure, path: cookiePath, hostOnly });
    }
  }
}

function getCookieHeader(session: SessionState, url: string): string {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  const reqPath = parsed.pathname || '/';
  const isHttps = parsed.protocol === 'https:';
  const merged = new Map<string, string>();

  for (const [storedDomain, jar] of session.cookies.entries()) {
    for (const [k, rec] of jar.entries()) {
      const hostMatch = rec.hostOnly
        ? host === storedDomain
        : host === storedDomain || host.endsWith(`.${storedDomain}`);
      if (!hostMatch) continue;
      if (rec.secure && !isHttps) continue;
      if (!reqPath.startsWith(rec.path)) continue;
      merged.set(k, rec.value);
    }
  }
  return Array.from(merged.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function recordDiscoveredLinks(session: SessionState, html: string, expectedEpoch: number): void {
  if (session.authEpoch !== expectedEpoch) return;
  const matches = html.matchAll(/href="(?:https?:\/\/[^/]+)?(\/maimai-mobile\/[^"#?]+)"/gi);
  for (const m of matches) {
    if (session.discoveredPaths.size >= MAX_DISCOVERED_PATHS) break;
    if (m[1]) session.discoveredPaths.add(m[1]);
  }
}

function isAllowedRedirectHost(session: SessionState, hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (BUILTIN_UPSTREAM_HOSTS.has(h) || h.endsWith('.am-all.net') || h.endsWith('.sega.jp') || h.endsWith('.sega.com')) {
    return true;
  }
  if (session.serverId === 'custom' && session.customOrigin) {
    try {
      if (new URL(session.customOrigin).hostname.toLowerCase() === h) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export function resolveSameOriginMaimaiUrl(origin: string, rawPath: string): string {
  const base = new URL(origin);
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error('INVALID_UPSTREAM_PATH');
  }
  const resolved = new URL(rawPath.trim(), base);
  if (resolved.origin !== base.origin) {
    throw new Error('FORBIDDEN_CROSS_ORIGIN_TARGET');
  }
  if (!resolved.pathname.startsWith('/maimai-mobile/')) {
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
  let body = options.body;
  const extraHeaders = { ...((options.headers as Record<string, string>) || {}) };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (session.authEpoch !== expectedEpoch) {
      throw new Error('SESSION_REVOKED');
    }

    const parsedCurrent = await assertSafeOutboundUrl(currentUrl);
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

    const response = await fetch(currentUrl, {
      method,
      headers,
      body,
      redirect: 'manual',
      signal,
    });

    storeCookiesFromResponse(session, currentUrl, response, expectedEpoch);

    const status = response.status;
    const location = response.headers.get('location');
    if (location && [301, 302, 303, 307, 308].includes(status)) {
      const nextParsed = new URL(location, currentUrl);
      // Block HTTPS -> HTTP protocol downgrades and unallowlisted redirect hosts
      if (parsedCurrent.protocol === 'https:' && nextParsed.protocol !== 'https:') {
        throw new Error('BLOCKED_HTTPS_DOWNGRADE');
      }
      if (!isAllowedRedirectHost(session, nextParsed.hostname)) {
        throw new Error('FORBIDDEN_REDIRECT_HOST');
      }
      await assertSafeOutboundUrl(nextParsed.toString());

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
  const cleaned = rawCookieString.replace(/^cookie\s*:\s*/i, '').trim();
  const pairs = cleaned.split(/[;\n]+/);
  for (const pair of pairs) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = trimmed.slice(0, eqIdx).trim();
    const v = trimmed.slice(eqIdx + 1).trim();
    if (k && v) {
      jar.set(k, { value: v, secure: true, path: '/', hostOnly: true });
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
      if (parsedJar.has('clal')) {
        session.cookies.set(
          'lng-tgk-aime-gw.am-all.net',
          new Map([['clal', { ...parsedJar.get('clal')!, secure: true, path: '/', hostOnly: true }]])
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
    const reauthRes = await fetchWithJar(session, `${def.origin}/maimai-mobile/`, {}, 12, expectedEpoch);
    if (isLoginGatewayUrl(reauthRes.finalUrl)) return false;
    const verified = await handleAimeSelectionIfNeeded(session, def.origin, reauthRes, expectedEpoch);
    return verified.ok;
  } catch {
    return false;
  }
}

function setBoundedPageCache(session: SessionState, key: string, html: string): void {
  const now = Date.now();
  for (const [k, v] of session.pageCache.entries()) {
    if (now - v.fetchedAt > PAGE_CACHE_TTL_MS) {
      session.pageCache.delete(k);
    }
  }
  if (!session.pageCache.has(key) && session.pageCache.size >= MAX_PAGE_CACHE_ENTRIES) {
    const oldest = session.pageCache.keys().next().value;
    if (oldest !== undefined) session.pageCache.delete(oldest);
  }
  session.pageCache.set(key, { html, fetchedAt: now });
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
  refererPath = '/maimai-mobile/home/'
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
    // Enforce same-origin /maimai-mobile/ target & referer paths (blocks arbitrary absolute URL SSRF)
    const url = resolveSameOriginMaimaiUrl(origin, targetPath);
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

export async function fetchAllowedAsset(
  session: SessionState,
  rawUrl: string
): Promise<{ buffer: Buffer; contentType: string; usedCookies: boolean }> {
  const allowedHosts = new Set([
    'maimaidx-eng.com',
    'maimaidx.jp',
    'lng-tgk-aime-gw.am-all.net',
    'dp4p6x0xfi5o9.cloudfront.net',
  ]);
  if (session.serverId === 'custom' && session.customOrigin) {
    try {
      allowedHosts.add(new URL(session.customOrigin).hostname.toLowerCase());
    } catch {
      // ignore
    }
  }

  const validateAssetUrl = async (candidateUrl: string): Promise<URL> => {
    const parsed = await assertSafeOutboundUrl(candidateUrl);
    if (parsed.port !== '' && parsed.port !== '443') {
      throw new Error('FORBIDDEN_ASSET_PORT');
    }
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
      throw new Error('FORBIDDEN_ASSET_HOST');
    }
    return parsed;
  };

  let currentUrl = rawUrl;
  let usedCookies = false;
  const def = getActiveServerDef(session);
  const referer =
    def.id !== 'demo' ? `${def.origin}/maimai-mobile/home/` : 'https://maimaidx-eng.com/maimai-mobile/home/';

  for (let hop = 0; hop <= 4; hop++) {
    const parsed = await validateAssetUrl(currentUrl);
    const isCdn = parsed.hostname.toLowerCase() === 'dp4p6x0xfi5o9.cloudfront.net';
    const cookieHeader =
      !isCdn && session.authenticated && session.mode === 'live'
        ? getCookieHeader(session, currentUrl)
        : '';
    if (cookieHeader) usedCookies = true;

    const res = await fetch(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(ASSET_TIMEOUT_MS),
      headers: {
        'User-Agent': USER_AGENT,
        ...(isCdn ? {} : { Referer: referer }),
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
    });

    const loc = res.headers.get('location');
    if (loc && [301, 302, 303, 307, 308].includes(res.status)) {
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`ASSET_HTTP_${res.status}`);
    }

    const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME.has(rawMime)) {
      throw new Error('FORBIDDEN_ASSET_MIME');
    }

    const buffer = await readResponseBufferWithLimit(res, MAX_ASSET_BYTES);
    return {
      buffer,
      contentType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
      usedCookies,
    };
  }

  throw new Error('TOO_MANY_ASSET_REDIRECTS');
}
